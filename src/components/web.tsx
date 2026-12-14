"use client";

// "From the web" for one insight. Runs only when the founder asks: the agent
// proposes searches, the founder edits them, then runs them. Results stay in
// their own dashed box, never mixed with customer evidence.

import { useState } from "react";
import { Icon } from "./ui";
import { getState, setState, useStore } from "@/lib/store";
import { addLog, projectPayload } from "@/lib/pipeline";
import { GROUPS, GROUP_ORDER, VERDICTS, type Insight, type SearchLog, type WebResearch } from "@/lib/types";

const KIND = { forum: "Forum", article: "Article", review: "Review", other: "Web page" } as const;

async function api<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Network error. Check your connection and try again.");
  }
  const json = await res.json().catch(() => ({ ok: false, error: `Server error (${res.status}).` }));
  addLog(json.calls);
  if (json.searches?.length) logSearches(json.searches, (body as { insightId: string }).insightId);
  if (!json.ok) {
    if (json.error === "rate_limited") throw new Error(`Free AI limit reached. Try again in ${json.retryAfter ?? 30} seconds.`);
    throw new Error(json.error);
  }
  return json.data as T;
}

function logSearches(s: { query: string; results: number }[], insightId: string) {
  const at = new Date().toISOString();
  const entries: SearchLog[] = s.map((x) => ({ insightId, query: x.query, results: x.results, at }));
  setState((st) => ({ searchLog: [...st.searchLog, ...entries] }));
}

function insightIn(i: Insight) {
  return { title: i.title, interpretation: i.interpretation.slice(0, 1500) };
}

export function WebPanel({ insight }: { insight: Insight }) {
  const s = useStore();
  const research: WebResearch | undefined = s.web[insight.id];
  const draft = s.webQueries[insight.id];
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"" | "suggest" | "run">("");
  const [error, setError] = useState("");

  const setDraft = (q: string[]) => setState((st) => ({ webQueries: { ...st.webQueries, [insight.id]: q } }));
  const showEditor = !research || editing;
  const queries = (draft ?? []).map((q) => q.trim()).filter((q) => q.length >= 3);

  async function suggest() {
    setBusy("suggest");
    setError("");
    try {
      const d = await api<{ queries: string[] }>("/api/web/queries", { insightId: insight.id, project: projectPayload(), insight: insightIn(insight) });
      setDraft(d.queries);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy("");
  }

  async function run() {
    setBusy("run");
    setError("");
    const N = getState().transcripts.length;
    const evidence = `${insight.participants.length} of ${N} people; ` +
      GROUP_ORDER.filter((g) => insight.groups[g]).map((g) => `${GROUPS[g].label.toLowerCase()}: ${insight.groups[g]}`).join(", ");
    try {
      const d = await api<WebResearch>("/api/web/research", {
        insightId: insight.id,
        project: projectPayload(),
        insight: { ...insightIn(insight), evidence: evidence.slice(0, 300) },
        queries: queries.slice(0, 5),
        used: getState().searchLog.length,
      });
      setState((st) => ({ web: { ...st.web, [insight.id]: d } }));
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy("");
  }

  const v = research ? VERDICTS[research.verdict] : null;

  return (
    <details className="toggle web">
      <summary>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="toggle-title">From the web</span>
          {v && <span className="pill" style={{ background: v.bg, color: v.fg }}>{v.label}</span>}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontWeight: 700 }}>
          {research && research.sources.length > 0 && `${research.sources.length} ${research.sources.length === 1 ? "source" : "sources"}`}
          {Icon.chevron}
        </span>
      </summary>

      <div className="toggle-body">
        {showEditor ? (
          <>
            {!draft ? (
              <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={suggest} disabled={!!busy}>
                {busy === "suggest" ? "Suggesting…" : "Suggest searches"}
              </button>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {draft.map((q, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <label htmlFor={`wq-${insight.id}-${i}`} className="sr-only">Search {i + 1}</label>
                    <input
                      id={`wq-${insight.id}-${i}`} className="qinput" value={q} maxLength={200}
                      onChange={(e) => setDraft(draft.map((x, k) => (k === i ? e.target.value : x)))}
                    />
                    <button type="button" className="iconbtn" aria-label={`Remove search ${i + 1}`} onClick={() => setDraft(draft.filter((_, k) => k !== i))}>{Icon.close}</button>
                  </div>
                ))}
                {draft.length < 5 && (
                  <button type="button" className="linkbtn small" style={{ alignSelf: "flex-start" }} onClick={() => setDraft([...draft, ""])}>Add search</button>
                )}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button type="button" className="btn sm blue" onClick={run} disabled={!!busy || queries.length === 0}>
                    {busy === "run" ? "Searching…" : `Run ${queries.length} ${queries.length === 1 ? "search" : "searches"}`}
                  </button>
                  {research && <button type="button" className="btn sm" onClick={() => setEditing(false)} disabled={!!busy}>Cancel</button>}
                </div>
              </div>
            )}
          </>
        ) : (
          research && (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>Searched:</span>
                {research.queries.map((q) => <span key={q} className="chip">{q}</span>)}
                <button
                  type="button" className="linkbtn" style={{ fontSize: 13 }}
                  onClick={() => { if (!draft) setDraft(research.queries); setEditing(true); }}
                >
                  Edit searches
                </button>
              </div>
              <div style={{ background: "var(--paper)", border: "2px solid var(--ink)", borderRadius: 14, padding: "12px 14px", lineHeight: 1.5 }}>{research.summary}</div>
              {research.sources.map((src) => (
                <div key={src.url} style={{ display: "flex", gap: 12, alignItems: "flex-start", borderBottom: "2px solid var(--sand)", paddingBottom: 12 }}>
                  <span style={{ flex: "0 0 76px", fontSize: 12, fontWeight: 700, border: "2px solid var(--ink)", borderRadius: 8, padding: "2px 0", textAlign: "center" }}>{KIND[src.kind]}</span>
                  <div style={{ flex: "1 1 auto", minWidth: 0, lineHeight: 1.45 }}>
                    <div>{src.paraphrase}</div>
                    <a href={src.url} target="_blank" rel="noopener noreferrer nofollow" style={{ fontSize: 13, fontWeight: 700 }}>{src.site || src.url}</a>
                  </div>
                </div>
              ))}
            </>
          )
        )}
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    </details>
  );
}
