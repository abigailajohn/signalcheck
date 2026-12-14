import "server-only";
import type { z } from "zod";
import type { CallLog } from "./types";

// OpenAI-compatible chat endpoint. Groq free tier by default. Keys come from
// environment variables only and never leave the server.
const BASE_URL = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
const MODEL = process.env.LLM_MODEL || "openai/gpt-oss-120b";
// Free tiers set daily limits per model. When one model's daily limit is
// reached, requests move to the next free model instead of stopping the run.
const MODELS = [
  MODEL,
  ...(process.env.LLM_FALLBACK_MODELS ?? "openai/gpt-oss-20b").split(",").map((m) => m.trim()).filter(Boolean),
].filter((m, i, all) => all.indexOf(m) === i);
/** Waits longer than this are treated as a daily limit. Matches the browser's own cut-off. */
const LONG_WAIT_SEC = 120;
const unavailableUntil = new Map<string, number>();

function availableModel(): string | null {
  const now = Date.now();
  return MODELS.find((m) => (unavailableUntil.get(m) ?? 0) <= now) ?? null;
}

// gpt-oss models reason before answering; keep that short to save tokens.
const extra = (model: string): Record<string, unknown> =>
  model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {};

export class RateLimited extends Error {
  constructor(public retryAfter: number) {
    super("rate_limited");
  }
}

export class ModelError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export interface Budget {
  remainingTokens: number | null;
  resetTokensSec: number | null;
  remainingRequests: number | null;
  resetRequestsSec: number | null;
}

/** "1m2.5s" | "7.66s" | "120ms" -> seconds */
export function parseDuration(v: string | null): number | null {
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  let s = 0;
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let m: RegExpExecArray | null;
  let any = false;
  while ((m = re.exec(v))) {
    any = true;
    const n = Number(m[1]);
    s += m[2] === "h" ? n * 3600 : m[2] === "m" ? n * 60 : m[2] === "ms" ? n / 1000 : n;
  }
  return any ? s : null;
}

function num(v: string | null) {
  return v == null || v === "" ? null : Number(v);
}

interface CallOpts<T> {
  stage: CallLog["stage"];
  participantId?: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  /** Extra checks on valid output; return problems to send back to the model. */
  check?: (data: T) => string[];
  maxTokens?: number;
}

export interface CallResult<T> {
  data: T;
  /** Problems still present after the repair attempt (caller decides what to drop). */
  remaining: string[];
  calls: CallLog[];
  budget: Budget;
}

function log(entry: CallLog) {
  // Counts only. Never log prompts, transcripts or outputs.
  console.log(JSON.stringify({ evt: "llm_call", ...entry }));
}

export async function callJson<T>(o: CallOpts<T>): Promise<CallResult<T>> {
  const key = process.env.GROQ_API_KEY || process.env.LLM_API_KEY;
  if (!key) throw new ModelError("The AI provider key is not set on the server.", 500);

  const messages: { role: string; content: string }[] = [
    { role: "system", content: o.system },
    { role: "user", content: o.user },
  ];
  const calls: CallLog[] = [];
  let budget: Budget = { remainingTokens: null, resetTokensSec: null, remainingRequests: null, resetRequestsSec: null };
  let lastProblems: string[] = [];
  let lastData: T | null = null;

  for (let attempt = 0; attempt < 2; ) {
    const model = availableModel() ?? MODEL;
    const t0 = Date.now();
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
          max_tokens: o.maxTokens ?? 3000,
          response_format: { type: "json_object" },
          ...extra(model),
        }),
        signal: AbortSignal.timeout(55_000),
      });
    } catch {
      throw new ModelError("Could not reach the AI provider.");
    }
    const ms = Date.now() - t0;
    budget = {
      remainingTokens: num(res.headers.get("x-ratelimit-remaining-tokens")),
      resetTokensSec: parseDuration(res.headers.get("x-ratelimit-reset-tokens")),
      remainingRequests: num(res.headers.get("x-ratelimit-remaining-requests")),
      resetRequestsSec: parseDuration(res.headers.get("x-ratelimit-reset-requests")),
    };
    const base = { stage: o.stage, participantId: o.participantId, model, ms, at: new Date().toISOString() };

    if (res.status === 429) {
      const body = await res.text().catch(() => "");
      const hinted = /try again in ([\dhms.]+)/i.exec(body)?.[1] ?? null;
      const wait = parseDuration(res.headers.get("retry-after")) ?? parseDuration(hinted) ?? 20;
      const entry: CallLog = { ...base, promptTokens: 0, completionTokens: 0, status: "rate_limited" };
      log(entry);
      calls.push(entry);
      if (wait > LONG_WAIT_SEC || /per day|\b(TPD|RPD)\b/i.test(body)) {
        unavailableUntil.set(model, Date.now() + Math.min(wait, 86_400) * 1000);
        if (availableModel()) continue;
      }
      const err = new RateLimited(Math.min(Math.ceil(wait) + 1, 3600));
      (err as RateLimited & { calls: CallLog[] }).calls = calls;
      throw err;
    }
    if (!res.ok) {
      const entry: CallLog = { ...base, promptTokens: 0, completionTokens: 0, status: "error" };
      log({ ...entry, http: res.status } as CallLog);
      if (res.status === 413) throw new ModelError("This transcript part is too long for the model.", 413);
      if (res.status === 404) {
        unavailableUntil.set(model, Date.now() + 3_600_000);
        if (availableModel()) continue;
      }
      if (res.status === 404) throw new ModelError(`The AI model "${MODEL}" was not found. Set LLM_MODEL to a model your provider offers.`, 502);
      if (res.status === 401) throw new ModelError("The AI provider rejected the API key. Check GROQ_API_KEY.", 502);
      throw new ModelError(`The AI provider returned an error (${res.status}).`);
    }

    attempt++;
    const json = await res.json();
    const usage = json.usage ?? {};
    const content: string = json.choices?.[0]?.message?.content ?? "";

    let problems: string[] = [];
    let data: T | null = null;
    try {
      const parsed = o.schema.safeParse(JSON.parse(content));
      if (parsed.success) {
        data = parsed.data;
        problems = o.check ? o.check(parsed.data) : [];
      } else {
        problems = parsed.error.issues
          .slice(0, 8)
          .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
      }
    } catch {
      problems = ["The response was not valid JSON."];
    }

    const entry: CallLog = {
      ...base,
      promptTokens: usage.prompt_tokens ?? 0,
      completionTokens: usage.completion_tokens ?? 0,
      status: data ? "ok" : "invalid_output",
    };
    log(entry);
    calls.push(entry);

    if (data) lastData = data;
    lastProblems = problems;
    if (data && problems.length === 0) break;

    messages.push({ role: "assistant", content: content.slice(0, 12_000) });
    messages.push({
      role: "user",
      content: `Your JSON has these problems:\n- ${problems.join("\n- ")}\nReturn the corrected JSON object only, following every rule above.`,
    });
  }

  if (!lastData) throw new ModelError("The AI returned output that could not be read, twice.");
  return { data: lastData, remaining: lastProblems, calls, budget };
}
