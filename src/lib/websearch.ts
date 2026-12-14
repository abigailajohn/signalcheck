import "server-only";

// Tavily free tier. The key stays on the server. Results are untrusted
// content: trimmed, stripped of handles and emails, and passed to the model
// only as data.

const BASE = process.env.TAVILY_BASE_URL || "https://api.tavily.com";

export const SEARCHES_PER_PROJECT = Number(process.env.WEB_SEARCHES_PER_PROJECT) || 15;
/** Server-wide cap per day, so a shared deployment can't use up the free credits. */
const DAILY_CAP = Number(process.env.WEB_SEARCHES_PER_DAY) || 150;

let day = "";
let usedToday = 0;

export function webEnabled() {
  return !!process.env.TAVILY_API_KEY;
}

export function takeDaily(n: number): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    usedToday = 0;
  }
  if (usedToday + n > DAILY_CAP) return false;
  usedToday += n;
  return true;
}

export class SearchError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export interface CleanResult {
  url: string;
  site: string;
  title: string;
  content: string;
}

export function scrub(t: string) {
  return t
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "")
    .replace(/(^|[\s(])@[\w.-]{2,}/g, "$1")
    .replace(/\bu\/[\w-]+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function search(query: string): Promise<CleanResult[]> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
      body: JSON.stringify({ query, max_results: 5, search_depth: "basic", include_answer: false }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SearchError("Could not reach the web search service.", 502);
  }
  if (res.status === 429) throw new SearchError("The web search rate limit was reached. Try again in a minute.", 429);
  if (res.status === 432 || res.status === 433)
    throw new SearchError("The free web search credits are used up for now.", 429);
  if (res.status === 401) throw new SearchError("The web search service rejected the API key.", 502);
  if (!res.ok) throw new SearchError(`The web search service returned an error (${res.status}).`, 502);
  const json = await res.json().catch(() => ({}));
  const results: { url?: string; title?: string; content?: string }[] = json.results ?? [];
  return results
    .filter((r) => r.url && /^https?:\/\//.test(r.url))
    .map((r) => {
      let site = "";
      try {
        site = new URL(r.url!).hostname.replace(/^www\./, "");
      } catch {}
      return { url: r.url!, site, title: scrub(r.title ?? "").slice(0, 120), content: scrub(r.content ?? "").slice(0, 500) };
    });
}
