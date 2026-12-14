import { NextResponse } from "next/server";
import { SynthesizeRequest, SynthesisOut } from "@/lib/schemas";
import { synthesisPrompt } from "@/lib/prompts";
import { callJson } from "@/lib/llm";
import { errorResponse } from "@/lib/route-errors";
import { stripViolations, violations } from "@/lib/guardrails";

export const maxDuration = 120;

// Stage 3: compare the short notes from one group of conversations. The model can only
// cite quote IDs it was given; it never supplies quote text.
export async function POST(req: Request) {
  const parsed = SynthesizeRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  const { project, participants, group } = parsed.data;

  const known = new Set(participants.flatMap((p) => p.quotes.map((q) => q.id)));

  const check = (d: SynthesisOut) => {
    const problems: string[] = [];
    const cited = [
      ...d.insights.flatMap((i) => [...i.quote_ids, ...i.counter_quote_ids]),
      ...d.contradictions.flatMap((c) => [...c.side_a, ...c.side_b]),
    ];
    const unknown = [...new Set(cited.filter((id) => !known.has(id)))];
    if (unknown.length) problems.push(`These quote IDs do not exist: ${unknown.slice(0, 10).join(", ")}. Cite only given IDs.`);
    d.insights.forEach((i, n) => {
      if (i.quote_ids.filter((id) => known.has(id)).length === 0)
        problems.push(`Insight ${n + 1} ("${i.title}") cites no valid quote IDs.`);
    });
    d.contradictions.forEach((c, n) => {
      if (!c.side_a.some((id) => known.has(id)) || !c.side_b.some((id) => known.has(id)))
        problems.push(`Contradiction ${n + 1} needs valid quote IDs on both sides.`);
    });
    for (const t of texts(d)) {
      const v = violations(t);
      if (v.length) problems.push(`This text ${v[0]}, which is not allowed: ${JSON.stringify(t.slice(0, 160))}`);
    }
    if (d.insights.length === 0) problems.push("No insights were returned.");
    return problems;
  };

  const { system, user } = synthesisPrompt(project, participants, group);
  try {
    const result = await callJson({ stage: "synthesize", system, user, schema: SynthesisOut, check, maxTokens: 3000 });
    return NextResponse.json({ ok: true, data: clean(result.data, known), calls: result.calls, budget: result.budget });
  } catch (e) {
    return errorResponse(e);
  }
}

function texts(d: SynthesisOut): string[] {
  return [
    ...d.insights.flatMap((i) => [i.title, i.interpretation, i.research_gap ?? "", i.follow_up ?? ""]),
    ...d.contradictions.flatMap((c) => [c.question, c.why_it_matters]),
    ...d.gaps.flatMap((g) => [g.question, g.basis, g.follow_up]),
  ].filter(Boolean);
}

// Whatever survived the repair attempt: drop unknown IDs and empty items,
// remove any sentence that still breaks the rules.
function clean(d: SynthesisOut, known: Set<string>): SynthesisOut {
  const ok = (ids: string[]) => [...new Set(ids.filter((id) => known.has(id)))];
  const s = (t?: string) => (t ? stripViolations(t) : t);
  return {
    insights: d.insights
      .map((i) => ({
        ...i,
        title: s(i.title)!,
        interpretation: s(i.interpretation)!,
        research_gap: s(i.research_gap),
        follow_up: s(i.follow_up),
        quote_ids: ok(i.quote_ids),
        counter_quote_ids: ok(i.counter_quote_ids).filter((id) => !i.quote_ids.includes(id)),
      }))
      .filter((i) => i.quote_ids.length > 0 && i.title && i.interpretation),
    contradictions: d.contradictions
      .map((c) => ({ ...c, question: s(c.question)!, why_it_matters: s(c.why_it_matters)!, side_a: ok(c.side_a), side_b: ok(c.side_b) }))
      .filter((c) => c.side_a.length && c.side_b.length && c.question),
    gaps: d.gaps
      .map((g) => ({ question: s(g.question)!, basis: s(g.basis)!, follow_up: s(g.follow_up)! }))
      .filter((g) => g.question),
  };
}
