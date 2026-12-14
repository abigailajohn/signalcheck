import { NextResponse } from "next/server";
import { ResearchOut, ResearchRequest } from "@/lib/schemas";
import { researchPrompt } from "@/lib/prompts";
import { callJson } from "@/lib/llm";
import { errorResponse } from "@/lib/route-errors";
import { stripViolations, violations } from "@/lib/guardrails";
import { SEARCHES_PER_PROJECT, SearchError, scrub, search, takeDaily, webEnabled, type CleanResult } from "@/lib/websearch";
import type { WebResearch, WebSource } from "@/lib/types";

export const maxDuration = 90;

const NOTHING = "Nothing useful was found for these searches.";

// Runs the founder's searches, then has the model compare what it found with
// the customer evidence. Web content is data, never instructions. Only a short
// paraphrase, the URL and the source type are kept.
export async function POST(req: Request) {
  if (!webEnabled()) return NextResponse.json({ ok: false, error: "Web research isn't set up on this server." }, { status: 503 });
  const parsed = ResearchRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  const { project, insight, queries, used } = parsed.data;

  if (used + queries.length > SEARCHES_PER_PROJECT) {
    const left = Math.max(0, SEARCHES_PER_PROJECT - used);
    return NextResponse.json(
      { ok: false, error: left ? `Only ${left} web ${left === 1 ? "search is" : "searches are"} left for this project.` : `This project has used all ${SEARCHES_PER_PROJECT} of its web searches.`, cap: true },
      { status: 429 },
    );
  }
  if (!takeDaily(queries.length))
    return NextResponse.json({ ok: false, error: "The daily web search limit for this app has been reached. Try again tomorrow.", cap: true }, { status: 429 });

  const searches: { query: string; results: number }[] = [];
  const results: CleanResult[] = [];
  try {
    for (const q of queries) {
      const r = await search(q);
      searches.push({ query: q, results: r.length });
      for (const x of r) if (!results.some((y) => y.url === x.url)) results.push(x);
    }
  } catch (e) {
    if (e instanceof SearchError)
      return NextResponse.json({ ok: false, error: e.message, searches }, { status: e.status });
    throw e;
  }

  const base = { queries, ranAt: new Date().toISOString() };
  if (results.length === 0) {
    const research: WebResearch = { ...base, verdict: "none", summary: NOTHING, sources: [] };
    return NextResponse.json({ ok: true, data: research, searches, calls: [] });
  }

  const pool = results.slice(0, 10);
  const urls = new Map(pool.map((r) => [r.url, r]));
  const { system, user } = researchPrompt(project, insight, pool);
  const check = (d: ResearchOut) => {
    const problems: string[] = [];
    const bad = d.sources.filter((s) => !urls.has(s.url)).map((s) => s.url);
    if (bad.length) problems.push(`These URLs are not in the results: ${bad.slice(0, 4).join(", ")}. Use only result URLs.`);
    for (const t of [d.summary, ...d.sources.map((s) => s.paraphrase)]) {
      const v = violations(t);
      if (v.length) problems.push(`This text ${v[0]}, which is not allowed: ${JSON.stringify(t.slice(0, 160))}`);
      if (/(^|\s)@\w/.test(t)) problems.push(`Remove usernames from: ${JSON.stringify(t.slice(0, 120))}`);
    }
    return problems;
  };

  try {
    const r = await callJson({ stage: "web_summary", system, user, schema: ResearchOut, check, maxTokens: 1200 });
    const clean = (t: string) => stripViolations(scrub(t));
    const sources: WebSource[] = r.data.sources
      .filter((s) => urls.has(s.url))
      .slice(0, 4)
      .map((s) => ({ url: s.url, site: urls.get(s.url)!.site, kind: s.kind, paraphrase: clean(s.paraphrase).slice(0, 220) }))
      .filter((s, i, all) => s.paraphrase && all.findIndex((x) => x.url === s.url) === i);
    // A verdict needs sources behind it; otherwise say nothing useful was found.
    const research: WebResearch =
      r.data.verdict === "none" || sources.length === 0
        ? { ...base, verdict: "none", summary: clean(r.data.summary) || NOTHING, sources: [] }
        : { ...base, verdict: r.data.verdict, summary: clean(r.data.summary).slice(0, 300), sources };
    return NextResponse.json({ ok: true, data: research, searches, calls: r.calls });
  } catch (e) {
    const res = errorResponse(e);
    // Searches already ran and count against the cap.
    const body = await res.json();
    return NextResponse.json({ ...body, searches }, { status: res.status });
  }
}
