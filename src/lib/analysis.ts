// Turns comparison output into the analysis the screens show. Counts,
// evidence groups and confidence are computed here from verified quotes,
// never taken from the model.

import type {
  Analysis, Confidence, EvidenceGroup, Insight, ParticipantNotes, Quote, StepKey, Transcript,
} from "./types";
import { GROUP_ORDER, STEPS, groupOf } from "./types";
import { recheck } from "./verify";
import type { SynthesisOut } from "./schemas";

export function quoteIndex(notes: Record<string, ParticipantNotes>): Map<string, Quote> {
  const m = new Map<string, Quote>();
  for (const n of Object.values(notes)) for (const q of n.quotes) m.set(q.id, q);
  return m;
}

export function byPid(a: string, b: string) {
  return Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, ""));
}

/**
 * One group per person: the group most of their supporting quotes fall in.
 * Ties go to "already doing it", then "reason against", then "would".
 */
export function groupCounts(quotes: Quote[]): Record<EvidenceGroup, number> {
  const out: Record<EvidenceGroup, number> = { doing: 0, would: 0, against: 0 };
  const byPerson = new Map<string, Record<EvidenceGroup, number>>();
  for (const q of quotes) {
    const c = byPerson.get(q.participantId) ?? { doing: 0, would: 0, against: 0 };
    c[groupOf(q.type)]++;
    byPerson.set(q.participantId, c);
  }
  const tie: EvidenceGroup[] = ["doing", "against", "would"];
  for (const c of byPerson.values()) {
    const max = Math.max(c.doing, c.would, c.against);
    out[tie.find((g) => c[g] === max)!]++;
  }
  return out;
}

/**
 * High: half or more of the people, with real behaviour and no evidence against.
 * Low: 1-2 people, or only "would" statements.
 * Medium: everything else (several people, or some evidence against).
 */
export function confidence(quotes: Quote[], counter: number, total: number): Confidence {
  const people = new Set(quotes.map((q) => q.participantId)).size;
  const behaviour = quotes.some((q) => groupOf(q.type) === "doing");
  const onlyWould = quotes.length > 0 && quotes.every((q) => groupOf(q.type) === "would");
  if (people <= 2 || onlyWould) return "Low";
  if (people * 2 >= total && behaviour && counter === 0) return "High";
  return "Medium";
}

/**
 * Stage 4: verify every cited quote against its transcript again, then build
 * the analysis. Anything that fails is removed and counted. Quotes whose
 * transcript is no longer held (a later session) were verified at extraction.
 */
export function buildAnalysis(
  out: SynthesisOut,
  notes: Record<string, ParticipantNotes>,
  transcripts: Transcript[],
): Analysis {
  const quotes = quoteIndex(notes);
  const texts = new Map(transcripts.map((t) => [t.id, t.text]));
  const checkedIds = new Set<string>();
  const failed = new Set<string>();

  const valid = (id: string) => {
    const q = quotes.get(id);
    checkedIds.add(id);
    const text = q ? texts.get(q.participantId) : undefined;
    const ok = !!q && texts.has(q.participantId) && (!text || recheck(text, q.text, q.start));
    if (!ok) failed.add(id);
    return ok;
  };
  const keep = (ids: string[]) => [...new Set(ids)].filter(valid);
  const total = transcripts.length;

  const insights: Insight[] = out.insights
    .map((i, n) => {
      const quoteIds = keep(i.quote_ids);
      const counterQuoteIds = keep(i.counter_quote_ids).filter((id) => !quoteIds.includes(id));
      const qs = quoteIds.map((id) => quotes.get(id)!);
      const groups = groupCounts(qs);
      const mainGroup = GROUP_ORDER.reduce((a, g) => (groups[g] > groups[a] ? g : a), "doing" as EvidenceGroup);
      return {
        id: `i${n + 1}`,
        title: i.title,
        interpretation: i.interpretation,
        quoteIds,
        counterQuoteIds,
        researchGap: i.research_gap || undefined,
        followUp: i.follow_up || undefined,
        participants: [...new Set(qs.map((q) => q.participantId))].sort(byPid),
        groups,
        mainGroup,
        confidence: confidence(qs, counterQuoteIds.length, total),
      };
    })
    .filter((i) => i.quoteIds.length > 0)
    .sort((a, b) => b.participants.length - a.participants.length)
    .map((i, n) => ({ ...i, id: `i${n + 1}` }));

  const contradictions = out.contradictions
    .map((c, n) => ({ id: `c${n + 1}`, question: c.question, sideA: keep(c.side_a), sideB: keep(c.side_b), whyItMatters: c.why_it_matters }))
    .filter((c) => c.sideA.length && c.sideB.length);

  const gaps = out.gaps.map((g, n) => ({ id: `g${n + 1}`, question: g.question, basis: g.basis, followUp: g.follow_up }));

  return {
    insights,
    contradictions,
    gaps,
    verification: { checked: checkedIds.size, passed: checkedIds.size - failed.size, removed: failed.size },
    createdAt: new Date().toISOString(),
  };
}

export function stepCounts(notes: Record<string, ParticipantNotes>): { key: StepKey; label: string; n: number }[] {
  const all = Object.values(notes);
  return STEPS.map((s) => ({ ...s, n: all.filter((x) => !!x.steps?.[s.key]).length }));
}
