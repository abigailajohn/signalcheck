// Quote verification. A quote is shown only if it exists in its transcript.
// Matching ignores case, whitespace runs and typographic quote/dash variants;
// the text we keep is always the exact substring of the transcript.

import { turns } from "./anonymise";

const CHAR_MAP: Record<string, string> = {
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "`": "'",
  "“": '"', "”": '"', "„": '"',
  "–": "-", "—": "-", "−": "-",
  "…": "...",
};

interface Normalised {
  text: string;
  /** map[i] = index in the original string of normalised char i */
  map: number[];
}

function normalise(s: string): Normalised {
  let out = "";
  const map: number[] = [];
  let lastSpace = true;
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (/\s/.test(c)) {
      if (lastSpace) continue;
      out += " ";
      map.push(i);
      lastSpace = true;
      continue;
    }
    c = (CHAR_MAP[c] ?? c).toLowerCase();
    for (const ch of c) {
      out += ch;
      map.push(i);
    }
    lastSpace = false;
  }
  if (out.endsWith(" ")) {
    out = out.slice(0, -1);
    map.pop();
  }
  return { text: out, map };
}

/** Trim wrapping quote marks and edge punctuation the model may add or drop. */
function trimEdges(s: string) {
  return s.trim().replace(/^[\s"'“”‘’.,;:!?-]+|[\s"'“”‘’,;:-]+$/g, "");
}

export interface Located {
  text: string;
  start: number;
  speaker: string | null;
}

/**
 * Find a model-supplied quote in a transcript. Returns the exact transcript
 * substring, or null if it is not there verbatim (elisions with "..." fail).
 */
export function locateQuote(transcript: string, quote: string, norm?: Normalised): Located | null {
  const q = trimEdges(quote);
  if (q.split(/\s+/).length < 3) return null;
  if (/\.\.\.|…|\[|\]/.test(q)) return null; // elided or edited quotes are not verbatim
  const t = norm ?? normalise(transcript);
  const nq = normalise(q).text.replace(/[.!?]+$/, "");
  if (!nq) return null;
  const at = t.text.indexOf(nq);
  if (at < 0) return null;
  const start = t.map[at];
  let end = t.map[at + nq.length - 1] + 1;
  // Keep closing sentence punctuation if it directly follows.
  if (/[.!?]/.test(transcript[end] ?? "")) end++;
  const speaker = turns(transcript).find((tu) => start >= tu.start && start < tu.end)?.speaker ?? null;
  return { text: transcript.slice(start, end), start, speaker };
}

export function prepare(transcript: string) {
  return normalise(transcript);
}

/** Re-check a stored quote: the exact text must still sit at its offset. */
export function recheck(transcript: string, text: string, start: number): boolean {
  return transcript.slice(start, start + text.length) === text;
}
