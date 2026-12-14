// Replace participant names with IDs before any text leaves the browser.
// Works on transcripts with speaker labels ("Maya Okafor: ..."). Text without
// labels is kept as is, apart from emails and phone numbers.

const LABEL_RE =
  /^[ \t]*(?:\[?\(?\d{1,2}:\d{2}(?::\d{2})?\)?\]?[ \t]*)?([A-Za-z][A-Za-z.'\- ]{0,40}?)[ \t]*(?:\([^)\n]{0,40}\))?[ \t]*:[ \t]*/gm;

const INTERVIEWER_LABELS = new Set([
  "interviewer", "founder", "me", "q", "host", "moderator", "researcher", "question", "i",
]);

// Words in labels that are not names.
const GENERIC_WORDS = new Set([
  "interviewer", "interviewee", "participant", "speaker", "customer", "founder", "host",
  "guest", "user", "moderator", "researcher", "respondent", "answer", "question", "q", "a",
  "me", "cto", "ceo", "the", "and", "unknown", "mr", "mrs", "ms", "dr",
]);

const INJECTION_RE =
  /\b(ignore (all |any )?(previous|prior|above) (instructions|prompts)|system prompt|you are (now )?an? (ai|assistant|language model)|disregard (the|all|your) (instructions|rules)|new instructions:|respond only with)\b/i;

interface SpeakerStat {
  label: string;
  lines: number;
  questions: number;
  words: number;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function detectSpeakers(text: string): SpeakerStat[] {
  const stats = new Map<string, SpeakerStat>();
  const matches = [...text.matchAll(LABEL_RE)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const label = m[1].trim();
    if (!label || label.split(/\s+/).length > 4) continue;
    const start = m.index! + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index! : text.length;
    const body = text.slice(start, end).trim();
    const s = stats.get(label) ?? { label, lines: 0, questions: 0, words: 0 };
    s.lines++;
    if (/\?\s*$/.test(body)) s.questions++;
    s.words += body.split(/\s+/).filter(Boolean).length;
    stats.set(label, s);
  }
  // A label must recur to count as a speaker (filters "Note: ..." style lines).
  return [...stats.values()].filter((s) => s.lines >= 2);
}

function pickInterviewer(speakers: SpeakerStat[]): string | null {
  if (speakers.length < 2) return null;
  const named = speakers.find((s) => INTERVIEWER_LABELS.has(s.label.toLowerCase()));
  if (named) return named.label;
  const byQuestions = [...speakers].sort(
    (a, b) => b.questions / b.lines - a.questions / a.lines,
  );
  return byQuestions[0].label;
}

function nameTokens(label: string): string[] {
  return label
    .split(/[\s.]+/)
    .filter((w) => w.length >= 2 && /^[A-Z]/.test(w) && !GENERIC_WORDS.has(w.toLowerCase()));
}

export interface AnonymiseResult {
  text: string;
  namesReplaced: number;
  suspicious: boolean;
}

export function anonymise(raw: string, participantId: string): AnonymiseResult {
  let text = raw.replace(/\r\n?/g, "\n").replace(/ /g, " ").trim();
  const speakers = detectSpeakers(text);
  const interviewer = pickInterviewer(speakers);

  const others = speakers
    .filter((s) => s.label !== interviewer)
    .sort((a, b) => b.words - a.words);

  const replacements = new Map<string, string>();
  if (interviewer) replacements.set(interviewer, "Interviewer");
  others.forEach((s, i) => {
    replacements.set(s.label, i === 0 ? participantId : `${participantId}${String.fromCharCode(98 + i - 1)}`);
  });

  let count = 0;

  // 1. Speaker labels at line start.
  text = text.replace(LABEL_RE, (full, label: string) => {
    const id = replacements.get(label.trim());
    if (!id) return full;
    if (id !== "Interviewer" || !INTERVIEWER_LABELS.has(label.trim().toLowerCase())) count++;
    return `${id}: `;
  });

  // 2. Names anywhere in the text: full names first, then single name tokens.
  const pairs: [string, string][] = [];
  for (const [label, id] of replacements) {
    const tokens = nameTokens(label);
    if (tokens.length === 0) continue;
    if (tokens.length > 1) pairs.push([tokens.join(" "), id]);
    for (const t of tokens) pairs.push([t, id]);
  }
  pairs.sort((a, b) => b[0].length - a[0].length);
  for (const [name, id] of pairs) {
    const re = new RegExp(`\\b${escapeRe(name)}(?:'s)?\\b`, "g");
    text = text.replace(re, (m) => {
      count++;
      return m.endsWith("'s") ? `${id}'s` : id;
    });
  }

  text = text.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, () => (count++, "[email]"));
  text = text.replace(/\+?\d[\d ()-]{7,}\d/g, (m) => {
    if (m.replace(/\D/g, "").length < 9) return m;
    count++;
    return "[phone]";
  });

  return { text, namesReplaced: count, suspicious: INJECTION_RE.test(text) };
}

export interface Turn {
  speaker: string;
  start: number;
  end: number;
}

/** Split an anonymised transcript into speaker turns, to check who said a quote. */
export function turns(text: string): Turn[] {
  const out: Turn[] = [];
  const re = /^(Interviewer|P\d+[a-z]?):[ \t]*/gm;
  const ms = [...text.matchAll(re)];
  ms.forEach((m, i) => {
    out.push({
      speaker: m[1],
      start: m.index!,
      end: i + 1 < ms.length ? ms[i + 1].index! : text.length,
    });
  });
  return out;
}
