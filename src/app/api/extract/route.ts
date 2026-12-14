import { NextResponse } from "next/server";
import { ExtractRequest, ExtractionOut } from "@/lib/schemas";
import { extractionPrompt } from "@/lib/prompts";
import { callJson } from "@/lib/llm";
import { errorResponse } from "@/lib/route-errors";
import { locateQuote, prepare } from "@/lib/verify";

export const maxDuration = 120;

// Stage 2: one transcript (or one part of a long one) -> short structured notes
// with quotes that are verified verbatim against the text before returning.
export async function POST(req: Request) {
  const parsed = ExtractRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  const { participantId, project, text, part, parts } = parsed.data;

  const norm = prepare(text);
  const verifyQuotes = (d: ExtractionOut) =>
    d.quotes.map((q) => {
      const loc = locateQuote(text, q.text, norm);
      const ok = !!loc && loc.speaker !== "Interviewer";
      return { q, loc: ok ? loc : null };
    });

  const { system, user } = extractionPrompt(project, participantId, text, part, parts);
  try {
    const result = await callJson({
      stage: "extract",
      participantId,
      system,
      user,
      schema: ExtractionOut,
      maxTokens: 2500,
      // Only spend a repair call if most quotes failed verification.
      check: (d) => {
        const v = verifyQuotes(d);
        const bad = v.filter((x) => !x.loc);
        if (v.length > 0 && bad.length / v.length <= 0.4) return [];
        if (v.length === 0) return ["No quotes were returned. Add 5 to 10 exact quotes."];
        return [
          `These quotes are not exact, character-for-character copies of words spoken by ${participantId}: ` +
            bad.slice(0, 6).map((b) => JSON.stringify(b.q.text)).join("; "),
        ];
      },
    });

    const checked = verifyQuotes(result.data);
    const seen = new Set<number>();
    const quotes = checked
      .filter((x) => x.loc && !seen.has(x.loc.start) && seen.add(x.loc.start))
      .map((x) => ({ text: x.loc!.text, type: x.q.type, topic: x.q.topic }));

    const d = result.data;
    // Step quotes count on the dashboard only if they are verbatim participant words.
    const stepMap = { problem: d.steps.problem, workaround: d.steps.workaround, wouldTry: d.steps.would_try, paid: d.steps.paid };
    const steps: Record<string, string> = {};
    for (const [k, v] of Object.entries(stepMap)) {
      if (!v) continue;
      const loc = locateQuote(text, v, norm);
      if (loc && loc.speaker !== "Interviewer") steps[k] = loc.text;
    }
    return NextResponse.json({
      ok: true,
      data: {
        context: d.context,
        problems: d.problems,
        workarounds: d.workarounds,
        objections: d.objections,
        purchasingSignals: d.purchasing_signals,
        unknowns: d.unknowns,
        quotes,
        steps,
        droppedQuotes: checked.length - quotes.length,
      },
      calls: result.calls,
      budget: result.budget,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
