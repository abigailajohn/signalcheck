import { NextResponse } from "next/server";
import { QueriesOut, QueriesRequest } from "@/lib/schemas";
import { queriesPrompt } from "@/lib/prompts";
import { callJson } from "@/lib/llm";
import { errorResponse } from "@/lib/route-errors";
import { SEARCHES_PER_PROJECT, webEnabled } from "@/lib/websearch";

export const maxDuration = 60;

// Proposes 2-3 searches from the project's problem and audience plus the
// insight's theme. Nothing is searched here; the founder edits and runs them.
export async function POST(req: Request) {
  if (!webEnabled()) return NextResponse.json({ ok: false, error: "Web research isn't set up on this server." }, { status: 503 });
  const parsed = QueriesRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  const { project, insight } = parsed.data;
  const { system, user } = queriesPrompt(project, insight);
  try {
    const r = await callJson({
      stage: "web_queries",
      system,
      user,
      schema: QueriesOut,
      maxTokens: 600,
      check: (d) => (d.queries.some((q) => /\bP\d+\b/.test(q)) ? ["Queries must not include participant IDs."] : []),
    });
    const queries = [...new Set(r.data.queries.map((q) => q.replace(/["']/g, "").replace(/\bP\d+\b/g, "").trim()))]
      .filter((q) => q.length >= 3)
      .slice(0, 3);
    return NextResponse.json({ ok: true, data: { queries, cap: SEARCHES_PER_PROJECT }, calls: r.calls });
  } catch (e) {
    return errorResponse(e);
  }
}
