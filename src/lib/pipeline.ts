"use client";

// Drives the pipeline from the browser: one short API request per step, so no
// request runs long. Paces requests to stay inside free-tier limits, waits out
// short rate limits with a visible countdown, and stops with a clear message
// when a long (daily) limit is hit. Finished work is kept, so "Try again"
// resumes where it stopped.

import { getState, setState } from "./store";
import { locateQuote, prepare } from "./verify";
import { buildAnalysis, quoteIndex } from "./analysis";
import type { CallLog, ParticipantNotes, Quote, StepKey, Transcript } from "./types";
import type { MergeOut, ProjectIn, SynthesisOut } from "./schemas";

// Groq free tier allows ~8K tokens per minute per request budget:
// ~3K of conversation text + ~1K of instructions + up to 2.5K of output.
const CHUNK_CHARS = 12_000;
// Size of one comparison group (notes JSON), ~2.75K tokens.
const GROUP_CHARS = 11_000;
const GROUP_MAX_PEOPLE = 12;
const MIN_GAP_MS = 2_000;
const MAX_RATE_RETRIES = 8;
/** Waits longer than this mean a daily limit: stop instead of waiting. */
const MAX_WAIT_SEC = 120;

interface Budget {
  remainingTokens: number | null;
  resetTokensSec: number | null;
  remainingRequests: number | null;
  resetRequestsSec: number | null;
}

let running = false;
let controller: AbortController | null = null;
let nextBudget: Budget | null = null;

class Cancelled extends Error {}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new Cancelled());
    }, { once: true });
  });
}

export function addLog(calls: CallLog[] | undefined) {
  if (calls?.length) setState((s) => ({ log: [...s.log, ...calls] }));
}

export function projectPayload(): ProjectIn {
  const { problem, building, audience, objective } = getState().project;
  return { problem, building, audience, objective };
}

export function formatWait(sec: number) {
  if (sec < 90) return `${Math.ceil(sec)} seconds`;
  if (sec < 5400) return `${Math.ceil(sec / 60)} minutes`;
  return `${Math.round(sec / 3600)} hours`;
}

/** Wait if the last response said the token budget is too low for the next request. */
async function pace(estimateTokens: number, signal: AbortSignal) {
  const b = nextBudget;
  let waitSec = MIN_GAP_MS / 1000;
  if (b?.remainingTokens != null && b.remainingTokens < estimateTokens && b.resetTokensSec)
    waitSec = Math.max(waitSec, b.resetTokensSec + 1);
  if (b?.remainingRequests != null && b.remainingRequests < 1 && b.resetRequestsSec)
    waitSec = Math.max(waitSec, b.resetRequestsSec + 1);
  if (waitSec > MAX_WAIT_SEC)
    throw new Error(`The free AI limit has been reached. It resets in about ${formatWait(waitSec)}. Finished work is kept.`);
  if (waitSec > 3) {
    setState((s) => ({ run: { ...s.run, status: "waiting", waitUntil: Date.now() + waitSec * 1000, message: "pacing" } }));
  }
  await sleep(waitSec * 1000, signal);
  setState((s) => ({ run: { ...s.run, status: "running", waitUntil: undefined, message: undefined } }));
}

async function post<T>(url: string, body: unknown, estimateTokens: number, signal: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await pace(estimateTokens, signal);
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      if (signal.aborted) throw new Cancelled();
      throw new Error("Network error. Check your connection and try again.", { cause: e });
    }
    const json = await res.json().catch(() => ({ ok: false, error: `Server error (${res.status}).` }));
    addLog(json.calls);
    if (json.budget) nextBudget = json.budget;

    if (res.status === 429) {
      const wait = Math.max(5, Number(json.retryAfter) || 20);
      if (wait > MAX_WAIT_SEC)
        throw new Error(`The free AI limit has been reached. It resets in about ${formatWait(wait)}. Finished work is kept.`);
      if (attempt >= MAX_RATE_RETRIES)
        throw new Error("The free AI limit was reached too many times in a row. Try again in a few minutes. Finished work is kept.");
      setState((s) => ({ run: { ...s.run, status: "waiting", waitUntil: Date.now() + wait * 1000, message: "rate_limited" } }));
      await sleep(wait * 1000, signal);
      nextBudget = null;
      continue;
    }
    if (!json.ok) throw new Error(json.error);
    return json.data as T;
  }
}

function chunks(text: string): string[] {
  if (text.length <= CHUNK_CHARS) return [text];
  const out: string[] = [];
  let cur = "";
  // Split at speaker turns (or paragraphs) so quotes are never cut in half.
  for (const block of text.split(/\n(?=(?:Interviewer|P\d+[a-z]?):)|\n\s*\n/)) {
    if (cur && cur.length + block.length + 1 > CHUNK_CHARS) {
      out.push(cur);
      cur = "";
    }
    cur += (cur ? "\n" : "") + block;
    while (cur.length > CHUNK_CHARS) {
      const cut = cur.lastIndexOf(". ", CHUNK_CHARS) + 1 || CHUNK_CHARS;
      out.push(cur.slice(0, cut));
      cur = cur.slice(cut).trimStart();
    }
  }
  if (cur) out.push(cur);
  return out;
}

interface ExtractData {
  context: string;
  problems: string[];
  workarounds: string[];
  objections: string[];
  purchasingSignals: string[];
  unknowns: string[];
  quotes: { text: string; type: Quote["type"]; topic: string }[];
  steps: Partial<Record<StepKey, string>>;
  droppedQuotes: number;
}

async function extractOne(t: Transcript, signal: AbortSignal): Promise<ParticipantNotes> {
  const project = projectPayload();
  const parts = chunks(t.text);
  const norm = prepare(t.text);
  const notes: ParticipantNotes = {
    participantId: t.id, context: "", problems: [], workarounds: [], objections: [],
    purchasingSignals: [], unknowns: [], quotes: [], steps: {}, droppedQuotes: 0,
  };
  for (let i = 0; i < parts.length; i++) {
    const d = await post<ExtractData>(
      "/api/extract",
      { participantId: t.id, project, text: parts[i], part: i, parts: parts.length },
      Math.ceil(parts[i].length / 4) + 3500,
      signal,
    );
    notes.context ||= d.context;
    notes.problems.push(...d.problems);
    notes.workarounds.push(...d.workarounds);
    notes.objections.push(...d.objections);
    notes.purchasingSignals.push(...d.purchasingSignals);
    notes.unknowns.push(...d.unknowns);
    notes.droppedQuotes += d.droppedQuotes;
    // Locate each server-verified quote in the full transcript for its offset.
    for (const q of d.quotes) {
      const loc = locateQuote(t.text, q.text, norm);
      if (!loc || loc.speaker === "Interviewer" || notes.quotes.some((x) => x.start === loc.start)) {
        notes.droppedQuotes++;
        continue;
      }
      notes.quotes.push({ id: `${t.id}-Q${notes.quotes.length + 1}`, participantId: t.id, text: loc.text, start: loc.start, type: q.type, topic: q.topic });
    }
    for (const [k, v] of Object.entries(d.steps ?? {}) as [StepKey, string][]) {
      if (!v || notes.steps[k]) continue;
      const loc = locateQuote(t.text, v, norm);
      if (loc && loc.speaker !== "Interviewer") notes.steps[k] = { text: loc.text, start: loc.start };
    }
  }
  return notes;
}

function synthPayload(n: ParticipantNotes) {
  return {
    id: n.participantId,
    context: n.context.slice(0, 300),
    problems: n.problems.slice(0, 5),
    workarounds: n.workarounds.slice(0, 5),
    objections: n.objections.slice(0, 5),
    purchasingSignals: n.purchasingSignals.slice(0, 5),
    unknowns: n.unknowns.slice(0, 3),
    quotes: n.quotes.slice(0, 14).map((q) => ({ id: q.id, type: q.type, topic: q.topic, text: q.text })),
  };
}

type SP = ReturnType<typeof synthPayload>;

export function makeGroups(ps: SP[]): SP[][] {
  const groups: SP[][] = [];
  let cur: SP[] = [];
  let size = 0;
  for (const p of ps) {
    const len = JSON.stringify(p).length;
    if (cur.length && (size + len > GROUP_CHARS || cur.length >= GROUP_MAX_PEOPLE)) {
      groups.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(p);
    size += len;
  }
  if (cur.length) groups.push(cur);
  // Balance group sizes so the last group is not tiny.
  if (groups.length > 1) {
    const per = Math.ceil(ps.length / groups.length);
    const out: SP[][] = [];
    for (let i = 0; i < ps.length; i += per) out.push(ps.slice(i, i + per));
    if (out.every((g) => g.reduce((n, p) => n + JSON.stringify(p).length, 0) <= GROUP_CHARS * 1.15)) return out;
  }
  return groups;
}

/** Combine per-group results into one comparison output, merging evidence in code. */
async function combine(batches: SynthesisOut[], signal: AbortSignal): Promise<SynthesisOut> {
  if (batches.length === 1) return batches[0];
  const quotes = quoteIndex(getState().notes);
  const people = (ids: string[]) => new Set(ids.map((id) => quotes.get(id)?.participantId).filter(Boolean)).size;
  const themes = batches.flatMap((b, g) =>
    b.insights.slice(0, 6).map((i, t) => ({
      id: `G${g + 1}-T${t + 1}`,
      title: i.title,
      interpretation: i.interpretation.slice(0, 120),
      people: people(i.quote_ids),
      against: people(i.counter_quote_ids),
      src: i,
    })),
  );
  const contras = batches.flatMap((b, g) => b.contradictions.map((c, k) => ({ id: `G${g + 1}-C${k + 1}`, question: c.question, src: c })));
  const gaps = batches.flatMap((b, g) => b.gaps.map((x, k) => ({ id: `G${g + 1}-X${k + 1}`, question: x.question, follow_up: x.follow_up })));

  const body = {
    project: projectPayload(),
    themes: themes.map(({ src: _s, ...t }) => (void _s, t)),
    contradictions: contras.map(({ src: _s, ...c }) => (void _s, c)),
    gaps: gaps.slice(0, 80),
  };
  const merged = await post<MergeOut>("/api/merge", body, Math.ceil(JSON.stringify(body).length / 4) + 4000, signal);

  const byId = new Map(themes.map((t) => [t.id, t.src]));
  return {
    insights: merged.themes.map((t) => {
      const src = t.from.map((id) => byId.get(id)!).filter(Boolean);
      return {
        title: t.title,
        interpretation: t.interpretation,
        quote_ids: [...new Set(src.flatMap((s) => s.quote_ids))],
        counter_quote_ids: [...new Set(src.flatMap((s) => s.counter_quote_ids))],
        research_gap: t.research_gap ?? src.find((s) => s.research_gap)?.research_gap,
        follow_up: t.follow_up ?? src.find((s) => s.follow_up)?.follow_up,
      };
    }),
    contradictions: merged.contradictions.map((id) => contras.find((c) => c.id === id)!.src).filter(Boolean),
    gaps: merged.gaps,
  };
}

export function isRunning() {
  return running;
}

export function cancelRun() {
  controller?.abort();
  setState((s) => ({ run: { ...s.run, status: "cancelled", waitUntil: undefined } }));
}

export async function runPipeline() {
  if (running) return;
  running = true;
  controller = new AbortController();
  const signal = controller.signal;
  nextBudget = null;
  setState((s) => ({ run: { status: "running", stage: "extract", startedAt: s.run.startedAt ?? Date.now() } }));

  try {
    // Stage 2: per-conversation extraction, one at a time. Finished ones are kept.
    const missing = getState().transcripts.filter((t) => !getState().notes[t.id] && !t.text);
    if (missing.length)
      throw new Error(`These files are no longer in this browser session. Remove them and add them again: ${missing.map((t) => t.fileName).join(", ")}.`);
    for (const t of getState().transcripts) {
      if (getState().notes[t.id]) continue;
      const n = await extractOne(t, signal);
      setState((s) => ({ notes: { ...s.notes, [t.id]: n } }));
    }

    // Stage 3: compare the short notes, in groups that fit the free-tier limit.
    const { transcripts, notes } = getState();
    const ps = transcripts.map((t) => notes[t.id]).filter(Boolean).map(synthPayload);
    const groups = makeGroups(ps);
    const key = ps.map((p) => `${p.id}:${p.quotes.length}`).join(",");
    const cached = getState().synth;
    const batches: (SynthesisOut | null)[] = cached?.key === key && cached.batches.length === groups.length ? [...cached.batches] : groups.map(() => null);
    const total = groups.length + (groups.length > 1 ? 1 : 0);
    const progress = () => setState((s) => ({ run: { ...s.run, stage: "synthesize", compare: { done: batches.filter(Boolean).length, total } } }));
    progress();
    for (let g = 0; g < groups.length; g++) {
      if (batches[g]) continue;
      const body = { project: projectPayload(), group: { index: g, total: groups.length }, participants: groups[g] };
      batches[g] = await post<SynthesisOut>("/api/synthesize", body, Math.ceil(JSON.stringify(body).length / 4) + 4000, signal);
      setState({ synth: { key, batches: [...batches] } });
      progress();
    }
    const out = await combine(batches as SynthesisOut[], signal);
    setState((s) => ({ run: { ...s.run, compare: { done: total, total } } }));

    // Stage 4: verify every cited quote again against its source transcript.
    setState((s) => ({ run: { ...s.run, stage: "verify" } }));
    const analysis = buildAnalysis(out, getState().notes, getState().transcripts);

    // Stage 5: dashboard data. A new analysis starts a new review.
    setState((s) => ({ run: { ...s.run, stage: "build" } }));
    setState({ analysis, reviews: {}, web: {}, webQueries: {}, run: { status: "done", stage: null } });
  } catch (e) {
    if (e instanceof Cancelled || signal.aborted) {
      setState((s) => ({ run: { ...s.run, status: "cancelled", waitUntil: undefined } }));
    } else {
      setState((s) => ({ run: { ...s.run, status: "error", waitUntil: undefined, message: (e as Error).message } }));
    }
  } finally {
    running = false;
    controller = null;
  }
}
