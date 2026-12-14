"use client";

import { useState } from "react";
import { Icon, Shell, useGuard } from "@/components/ui";
import { setState, reviewOf, type State } from "@/lib/store";
import { SECTIONS, toHtml, toMarkdown, usage, type Section } from "@/lib/report";
import type { AssumptionLevel, Decisions } from "@/lib/types";

const LEVEL: Record<AssumptionLevel, { label: string; bg: string; fg: string; w: string }> = {
  strong: { label: "Stronger evidence", bg: "var(--blue)", fg: "#fff", w: "80%" },
  some: { label: "Some evidence", bg: "#A9B8FF", fg: "var(--ink)", w: "50%" },
  none: { label: "Unproven", bg: "var(--coral)", fg: "var(--ink)", w: "15%" },
};
const ORDER: AssumptionLevel[] = ["none", "some", "strong"];

type Format = "pdf" | "word" | "md";

function sectionLabel(k: Section, s: State) {
  const a = s.analysis!;
  const accepted = a.insights.filter((i) => reviewOf(s, i.id).status === "accepted").length;
  return {
    objective: "Research objective",
    participants: `Participants (${s.transcripts.length})`,
    findings: `Accepted findings (${accepted})`,
    quotes: "Supporting quotes",
    contradictions: `Contradictions (${a.contradictions.length})`,
    limitations: "Limitations",
    questions: "Open questions",
    web: `From the web (${a.insights.filter((i) => s.web[i.id]).length})`,
    conclusions: "Your conclusions",
    usage: "AI usage for this run",
  }[k];
}

function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const el = document.createElement("a");
  el.href = url;
  el.download = name;
  el.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DecisionsPage() {
  const { s, ready } = useGuard((st) => !!st.analysis, "/project/new");
  const [sections, setSections] = useState<Set<Section>>(new Set(SECTIONS));
  const [unreviewed, setUnreviewed] = useState(false);
  const [format, setFormat] = useState<Format>("pdf");
  const [newText, setNewText] = useState("");
  if (!ready) return <Shell>{null}</Shell>;

  const d = s.decisions;
  const setD = (patch: Partial<Decisions>) => setState((st) => ({ decisions: { ...st.decisions, ...patch } }));
  const u = usage(s);

  const addAssumption = () => {
    const text = newText.trim();
    if (!text) return;
    setD({ assumptions: [...d.assumptions, { id: crypto.randomUUID(), text, level: "none" }] });
    setNewText("");
  };

  const exportReport = () => {
    const opts = { sections, includeUnreviewed: unreviewed };
    const base = (s.project.name || "signalcheck").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-report";
    if (format === "md") return download(`${base}.md`, "text/markdown;charset=utf-8", toMarkdown(s, opts));
    if (format === "word") return download(`${base}.doc`, "application/msword", toHtml(s, opts));
    const w = window.open("", "_blank");
    if (!w) return download(`${base}.html`, "text/html;charset=utf-8", toHtml(s, opts));
    w.document.write(toHtml(s, opts));
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <Shell>
      <h1 className="h1">Your decisions</h1>

      <div className="row">
        <div style={{ flex: "3 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 24 }}>
          <section aria-label="Assumptions" className="card">
            <h2 className="h2">Your assumptions</h2>
            {d.assumptions.map((x) => {
              const l = LEVEL[x.level];
              return (
                <div key={x.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, borderBottom: "2px solid var(--sand)", paddingBottom: 14 }}>
                  <span style={{ flex: "1 1 240px", minWidth: 0, fontWeight: 700, lineHeight: 1.35 }}>{x.text}</span>
                  <span className="track" style={{ flex: "0 0 140px", height: 18 }} aria-hidden="true"><span style={{ width: l.w, background: l.bg }} /></span>
                  <button
                    type="button" className="pill" style={{ background: l.bg, color: l.fg, cursor: "pointer", minHeight: 30 }}
                    onClick={() => setD({ assumptions: d.assumptions.map((y) => (y.id === x.id ? { ...y, level: ORDER[(ORDER.indexOf(y.level) + 1) % 3] } : y)) })}
                    aria-label={`${x.text}: ${l.label}. Change`}
                  >
                    {l.label}
                  </button>
                  <button type="button" className="iconbtn" aria-label={`Remove ${x.text}`} onClick={() => setD({ assumptions: d.assumptions.filter((y) => y.id !== x.id) })}>{Icon.close}</button>
                </div>
              );
            })}
            <form onSubmit={(e) => { e.preventDefault(); addAssumption(); }} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <label htmlFor="newa" className="sr-only">New assumption</label>
              <input id="newa" className="input" style={{ flex: "1 1 260px", width: "auto" }} placeholder="Add an assumption…" value={newText} onChange={(e) => setNewText(e.target.value)} />
              <button type="submit" className="btn" disabled={!newText.trim()}>Add</button>
            </form>
          </section>

          <section aria-label="Conclusions" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 18 }}>
            <div className="mine">
              <label htmlFor="learn" style={{ fontWeight: 800 }}>What did we learn?</label>
              <textarea id="learn" className="textarea on-white" rows={4} value={d.learned} onChange={(e) => setD({ learned: e.target.value })} />
            </div>
            <div className="mine">
              <label htmlFor="next" style={{ fontWeight: 800 }}>What do we investigate next?</label>
              <textarea id="next" className="textarea on-white" rows={4} value={d.next} onChange={(e) => setD({ next: e.target.value })} />
            </div>
            <div className="mine" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="decide" style={{ fontWeight: 800 }}>What are we deciding?</label>
              <textarea id="decide" className="textarea on-white" rows={3} placeholder="Write your decision in your own words…" value={d.deciding} onChange={(e) => setD({ deciding: e.target.value })} />
            </div>
          </section>
        </div>

        <div style={{ flex: "2 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: 24 }}>
          <section aria-label="Export" className="card" style={{ background: "var(--blue)", color: "#fff" }}>
            <h2 className="h2">Export report</h2>
            <div style={{ background: "#fff", color: "var(--ink)", border: "3px solid var(--ink)", borderRadius: 16, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              {SECTIONS.map((k) => (
                <label key={k} style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 500 }}>
                  <input
                    type="checkbox" checked={sections.has(k)} style={{ width: 22, height: 22, accentColor: "#3D5AFE", margin: 0, flex: "none" }}
                    onChange={(e) => {
                      const n = new Set(sections);
                      if (e.target.checked) n.add(k); else n.delete(k);
                      setSections(n);
                    }}
                  />
                  {sectionLabel(k, s)}
                </label>
              ))}
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 500, borderTop: "2px solid var(--sand)", paddingTop: 12 }}>
                <input type="checkbox" checked={unreviewed} onChange={(e) => setUnreviewed(e.target.checked)} style={{ width: 22, height: 22, accentColor: "#3D5AFE", margin: 0, flex: "none" }} />
                Include findings not yet reviewed (marked unreviewed)
              </label>
            </div>
            <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
              <legend style={{ fontWeight: 800, marginBottom: 10 }}>Format</legend>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {([["pdf", "PDF"], ["word", "Word"], ["md", "Markdown"]] as const).map(([k, label]) => (
                  <button key={k} type="button" className="btn sm fmt" aria-pressed={format === k} onClick={() => setFormat(k)}>{label}</button>
                ))}
              </div>
            </fieldset>
            <button type="button" className="btn lg ink" style={{ boxShadow: "5px 5px 0 var(--yellow)" }} onClick={exportReport}>Download report</button>
          </section>

          <section aria-label="AI usage" className="card" style={{ gap: 10 }}>
            <h2 className="h2" style={{ fontSize: 22 }}>AI usage this run</h2>
            <table className="log">
              <tbody>
                <tr><th scope="row">Model</th><td>{u.models.join(", ") || "-"}</td></tr>
                <tr><th scope="row">Model requests</th><td>{u.calls}{u.limited ? ` (${u.limited} rate-limited)` : ""}</td></tr>
                <tr><th scope="row">Web searches</th><td>{u.searches}</td></tr>
                <tr><th scope="row">Input tokens</th><td>{u.prompt.toLocaleString()}</td></tr>
                <tr><th scope="row">Output tokens</th><td>{u.completion.toLocaleString()}</td></tr>
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </Shell>
  );
}
