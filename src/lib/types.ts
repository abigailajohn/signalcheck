// Shared data model. Results are saved in this browser only; transcript text
// is kept for the current tab session and never saved.

export type EvidenceCode = "F" | "B" | "P" | "S" | "H" | "O";

/** Fine-grained evidence type, assigned per quote. */
export const EVIDENCE: Record<EvidenceCode, { label: string }> = {
  F: { label: "Paid money" },
  B: { label: "Does it now" },
  P: { label: "Did it before" },
  S: { label: "Says they will" },
  H: { label: "Might want it" },
  O: { label: "Objection" },
};

/** The three groups shown to the founder. Yellow is never used for evidence. */
export type EvidenceGroup = "doing" | "would" | "against";

export const GROUPS: Record<EvidenceGroup, { label: string; bg: string; fg: string }> = {
  doing: { label: "Already doing it", bg: "#3D5AFE", fg: "#FFFFFF" },
  would: { label: "Only said they would", bg: "#A9B8FF", fg: "#111111" },
  against: { label: "Gave a reason against", bg: "#111111", fg: "#FFFFFF" },
};

export const GROUP_ORDER: EvidenceGroup[] = ["doing", "would", "against"];

export function groupOf(t: EvidenceCode): EvidenceGroup {
  return t === "O" ? "against" : t === "S" || t === "H" ? "would" : "doing";
}

export interface ProjectInfo {
  name: string;
  problem: string;
  building: string;
  audience: string;
  objective: string;
  isSample?: boolean;
}

export interface Transcript {
  id: string;
  fileName: string;
  /**
   * Anonymised text. Held for the current tab session only, never saved;
   * empty when the project was reopened in a later session.
   */
  text: string;
  namesReplaced: number;
  /** Text contains phrases that look like instructions to an AI. Treated as data regardless. */
  suspicious: boolean;
}

/** A customer statement verified to exist verbatim in its transcript. */
export interface Quote {
  id: string; // e.g. "P1-Q3"
  participantId: string;
  text: string; // exact substring of the anonymised transcript
  start: number; // offset in transcript text
  type: EvidenceCode;
  topic: string;
}

/** The four "Interest vs. commitment" steps. Each is backed by a verified quote. */
export type StepKey = "problem" | "workaround" | "wouldTry" | "paid";

export const STEPS: { key: StepKey; label: string }[] = [
  { key: "problem", label: "Described the problem" },
  { key: "workaround", label: "Has a workaround today" },
  { key: "wouldTry", label: "Would try a solution" },
  { key: "paid", label: "Has paid for help before" },
];

export interface ParticipantNotes {
  participantId: string;
  context: string;
  problems: string[];
  workarounds: string[];
  objections: string[];
  purchasingSignals: string[];
  unknowns: string[];
  quotes: Quote[];
  steps: Partial<Record<StepKey, { text: string; start: number }>>;
  /** Quotes the model returned that were not found in the transcript and were dropped. */
  droppedQuotes: number;
}

export type Confidence = "Low" | "Medium" | "High";

export interface Insight {
  id: string;
  title: string;
  /** The AI's interpretation, never edited in place. */
  interpretation: string;
  quoteIds: string[];
  counterQuoteIds: string[];
  researchGap?: string;
  followUp?: string;
  // Computed in code from verified quotes, not taken from the model:
  participants: string[];
  /** Distinct people per evidence group; each person counted once. */
  groups: Record<EvidenceGroup, number>;
  mainGroup: EvidenceGroup;
  confidence: Confidence;
}

export interface Contradiction {
  id: string;
  question: string;
  sideA: string[]; // quote IDs
  sideB: string[];
  whyItMatters: string;
}

export interface Gap {
  id: string;
  question: string;
  basis: string;
  followUp: string;
}

export interface Analysis {
  insights: Insight[];
  contradictions: Contradiction[];
  gaps: Gap[];
  verification: { checked: number; passed: number; removed: number };
  createdAt: string;
}

export type ReviewStatus = "pending" | "accepted" | "rejected" | "needs_research";

export interface Review {
  status: ReviewStatus;
  /** Founder's own version of the interpretation, kept apart from the AI's. */
  editedInterpretation?: string;
  note?: string;
}

export type AssumptionLevel = "strong" | "some" | "none";

export interface Assumption {
  id: string;
  text: string;
  level: AssumptionLevel;
}

export interface Decisions {
  learned: string;
  next: string;
  deciding: string;
  assumptions: Assumption[];
}

// ---------- Web research (per insight, only when the founder asks) ----------

export type WebVerdict = "agrees" | "adds_detail" | "mixed" | "contradicts" | "none";

export const VERDICTS: Record<WebVerdict, { label: string; bg: string; fg: string }> = {
  agrees: { label: "Agrees with your conversations", bg: "#3D5AFE", fg: "#FFFFFF" },
  adds_detail: { label: "Adds detail", bg: "#A9B8FF", fg: "#111111" },
  mixed: { label: "Mixed", bg: "#C9B6FF", fg: "#111111" },
  contradicts: { label: "Contradicts", bg: "#FF6B4A", fg: "#111111" },
  none: { label: "Nothing useful found", bg: "#FFFFFF", fg: "#111111" },
};

export type SourceKind = "forum" | "article" | "review" | "other";

export interface WebSource {
  kind: SourceKind;
  /** Short paraphrase written by the model. Never a long quote or a username. */
  paraphrase: string;
  url: string;
  site: string;
}

export interface WebResearch {
  queries: string[];
  verdict: WebVerdict;
  summary: string;
  sources: WebSource[];
  ranAt: string;
}

export interface SearchLog {
  insightId: string;
  query: string;
  results: number;
  at: string;
}

export interface CallLog {
  stage: "extract" | "synthesize" | "merge" | "web_queries" | "web_summary";
  participantId?: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  ms: number;
  status: "ok" | "rate_limited" | "invalid_output" | "error";
  at: string;
}

export type RunStatus = "idle" | "running" | "waiting" | "error" | "done" | "cancelled";

export interface RunState {
  status: RunStatus;
  stage: "extract" | "synthesize" | "verify" | "build" | null;
  message?: string;
  waitUntil?: number;
  startedAt?: number;
  /** Real progress inside the comparing stage: groups done / total (+1 for combining). */
  compare?: { done: number; total: number };
}
