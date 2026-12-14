import { z } from "zod";

const str = z.string().trim();
const list = z.array(str.min(1)).default([]);
const evidence = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase().slice(0, 1))
  .pipe(z.enum(["F", "B", "P", "S", "H", "O"]));

export const ProjectIn = z.object({
  problem: str.max(2000).default(""),
  building: str.max(2000).default(""),
  audience: str.max(500).default(""),
  objective: str.max(2000).default(""),
});
export type ProjectIn = z.infer<typeof ProjectIn>;

// ---- Stage 2: per-conversation extraction ----
export const ExtractionOut = z.object({
  context: str.default(""),
  quotes: z
    .array(z.object({ text: str.min(1), type: evidence, topic: str.default("") }))
    .default([]),
  problems: list,
  workarounds: list,
  objections: list,
  purchasing_signals: list,
  unknowns: list,
  steps: z
    .object({
      problem: str.default(""),
      workaround: str.default(""),
      would_try: str.default(""),
      paid: str.default(""),
    })
    .default({ problem: "", workaround: "", would_try: "", paid: "" }),
});
export type ExtractionOut = z.infer<typeof ExtractionOut>;

export const ExtractRequest = z.object({
  participantId: z.string().regex(/^P\d{1,4}$/),
  project: ProjectIn,
  text: z.string().min(20).max(200_000),
  part: z.number().int().min(0).default(0),
  parts: z.number().int().min(1).default(1),
});

// ---- Stage 3: comparison (one group of conversations) ----
const ids = z.array(str).default([]);
export const SynthesisOut = z.object({
  insights: z
    .array(
      z.object({
        title: str.min(3).max(120),
        interpretation: str.min(10),
        quote_ids: ids,
        counter_quote_ids: ids,
        research_gap: str.optional(),
        follow_up: str.optional(),
      }),
    )
    .default([]),
  contradictions: z
    .array(z.object({ question: str.min(3), side_a: ids, side_b: ids, why_it_matters: str.default("") }))
    .default([]),
  gaps: z
    .array(z.object({ question: str.min(3), basis: str.default(""), follow_up: str.default("") }))
    .default([]),
});
export type SynthesisOut = z.infer<typeof SynthesisOut>;

const quoteIn = z.object({ id: str, type: z.enum(["F", "B", "P", "S", "H", "O"]), topic: str, text: str });
export const SynthesizeRequest = z.object({
  project: ProjectIn,
  group: z.object({ index: z.number().int().min(0), total: z.number().int().min(1) }).default({ index: 0, total: 1 }),
  participants: z
    .array(
      z.object({
        id: z.string().regex(/^P\d{1,4}$/),
        context: str.max(1000),
        problems: list,
        workarounds: list,
        objections: list,
        purchasingSignals: list,
        unknowns: list,
        quotes: z.array(quoteIn).max(60),
      }),
    )
    .min(1)
    .max(40),
});

// ---- Stage 3b: combine groups (only when there is more than one group) ----
export const MergeRequest = z.object({
  project: ProjectIn,
  themes: z
    .array(z.object({ id: str, title: str, interpretation: str.max(400), people: z.number().int(), against: z.number().int() }))
    .min(1)
    .max(150),
  contradictions: z.array(z.object({ id: str, question: str })).max(60),
  gaps: z.array(z.object({ id: str, question: str, follow_up: str.default("") })).max(80),
});

export const MergeOut = z.object({
  themes: z
    .array(
      z.object({
        title: str.min(3).max(120),
        interpretation: str.min(10),
        from: ids,
        research_gap: str.optional(),
        follow_up: str.optional(),
      }),
    )
    .default([]),
  contradictions: ids,
  gaps: z
    .array(z.object({ question: str.min(3), basis: str.default(""), follow_up: str.default("") }))
    .default([]),
});
export type MergeOut = z.infer<typeof MergeOut>;

// ---- Web research ----
const insightIn = z.object({ title: str.max(200), interpretation: str.max(1500) });

export const QueriesRequest = z.object({
  project: ProjectIn,
  insight: insightIn,
});
export const QueriesOut = z.object({ queries: z.array(str.min(3).max(120)).min(1).max(5) });

export const ResearchRequest = z.object({
  project: ProjectIn,
  insight: insightIn.extend({ evidence: str.max(300).default("") }),
  queries: z.array(str.min(3).max(200)).min(1).max(5),
  used: z.number().int().min(0),
});

export const ResearchOut = z.object({
  verdict: z.enum(["agrees", "adds_detail", "mixed", "contradicts", "none"]),
  summary: str.default(""),
  sources: z
    .array(
      z.object({
        url: str,
        kind: z.enum(["forum", "article", "review", "other"]).catch("other"),
        paraphrase: str.min(5),
      }),
    )
    .default([]),
});
export type ResearchOut = z.infer<typeof ResearchOut>;
