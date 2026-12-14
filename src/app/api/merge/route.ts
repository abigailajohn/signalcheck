import { NextResponse } from "next/server";
import { MergeOut, MergeRequest } from "@/lib/schemas";
import { mergePrompt } from "@/lib/prompts";
import { callJson } from "@/lib/llm";
import { errorResponse } from "@/lib/route-errors";
import { stripViolations, violations } from "@/lib/guardrails";

export const maxDuration = 120;

// Stage 3b: combine themes found in separate groups of conversations. The model
// only groups candidate theme IDs; quote evidence is merged in code, so it can
// never add or change a quote.
export async function POST(req: Request) {
  const parsed = MergeRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  const { project, themes, contradictions, gaps } = parsed.data;
  const themeIds = new Set(themes.map((t) => t.id));
  const contraIds = new Set(contradictions.map((c) => c.id));

  const check = (d: MergeOut) => {
    const problems: string[] = [];
    const unknown = [...new Set(d.themes.flatMap((t) => t.from).filter((id) => !themeIds.has(id)))];
    if (unknown.length) problems.push(`These theme IDs do not exist: ${unknown.slice(0, 10).join(", ")}.`);
    d.themes.forEach((t, n) => {
      if (!t.from.some((id) => themeIds.has(id))) problems.push(`Theme ${n + 1} ("${t.title}") lists no valid candidate IDs.`);
    });
    const bad = d.contradictions.filter((id) => !contraIds.has(id));
    if (bad.length) problems.push(`These contradiction IDs do not exist: ${bad.join(", ")}.`);
    const texts = [...d.themes.flatMap((t) => [t.title, t.interpretation, t.research_gap ?? "", t.follow_up ?? ""]), ...d.gaps.flatMap((g) => [g.question, g.basis, g.follow_up])];
    for (const t of texts.filter(Boolean)) {
      const v = violations(t);
      if (v.length) problems.push(`This text ${v[0]}, which is not allowed: ${JSON.stringify(t.slice(0, 160))}`);
    }
    if (d.themes.length === 0) problems.push("No themes were returned.");
    return problems;
  };

  const { system, user } = mergePrompt(project, themes, contradictions, gaps);
  try {
    const r = await callJson({ stage: "merge", system, user, schema: MergeOut, check, maxTokens: 3000 });
    const s = (t?: string) => (t ? stripViolations(t) : t);
    const used = new Set<string>();
    const data: MergeOut = {
      themes: r.data.themes
        .map((t) => {
          // Each candidate goes into one combined theme at most.
          const from = t.from.filter((id) => themeIds.has(id) && !used.has(id));
          from.forEach((id) => used.add(id));
          return { ...t, from, title: s(t.title)!, interpretation: s(t.interpretation)!, research_gap: s(t.research_gap), follow_up: s(t.follow_up) };
        })
        .filter((t) => t.from.length && t.title && t.interpretation),
      contradictions: [...new Set(r.data.contradictions.filter((id) => contraIds.has(id)))].slice(0, 3),
      gaps: r.data.gaps
        .map((g) => ({ question: s(g.question)!, basis: s(g.basis)!, follow_up: s(g.follow_up)! }))
        .filter((g) => g.question),
    };
    return NextResponse.json({ ok: true, data, calls: r.calls, budget: r.budget });
  } catch (e) {
    return errorResponse(e);
  }
}
