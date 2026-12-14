"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { GroupPill, Icon, QuoteLine, Shell, TranscriptDialog, useGuard } from "@/components/ui";
import { WebPanel } from "@/components/web";
import { quoteIndex } from "@/lib/analysis";
import { reviewOf, setReview, type State } from "@/lib/store";
import type { Confidence, Quote, ReviewStatus } from "@/lib/types";

const STATUS: Record<ReviewStatus, string> = {
  pending: "Waiting for review",
  accepted: "Accepted",
  rejected: "Rejected",
  needs_research: "Needs more research",
};

const CONF: Record<Confidence, React.CSSProperties> = {
  High: { background: "var(--mint)" },
  Medium: { background: "var(--white)" },
  Low: { background: "var(--sand)", borderStyle: "dashed" },
};

export default function InsightPage() {
  return (
    <Suspense fallback={null}>
      <Keyed />
    </Suspense>
  );
}

// Remount per insight so edit state never carries over.
function Keyed() {
  const { id } = useParams<{ id: string }>();
  return <Insight key={id} />;
}

function Insight() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { s, ready } = useGuard((st) => !!st.analysis?.insights.some((i) => i.id === id), "/project");
  const [editing, setEditing] = useState(search.get("edit") === "1");
  const [draft, setDraft] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<Quote | null>(null);

  if (!ready || !s.analysis) return <Shell>{null}</Shell>;
  const a = s.analysis;
  const insight = a.insights.find((i) => i.id === id)!;
  const quotes = quoteIndex(s.notes);
  const r = reviewOf(s, insight.id);
  const N = s.transcripts.length;
  const tOf = (pid: string) => s.transcripts.find((t) => t.id === pid);
  const support = insight.quoteIds.map((q) => quotes.get(q)).filter((q): q is Quote => !!q);
  const counter = insight.counterQuoteIds.map((q) => quotes.get(q)).filter((q): q is Quote => !!q);
  const shown = showAll ? support : support.slice(0, 3);

  const decide = (status: ReviewStatus) => {
    setReview(insight.id, { status });
    const after = goNext(s, insight.id);
    if (after) router.push(`/project/insights/${after}`);
  };

  const editText = draft ?? r.editedInterpretation ?? insight.interpretation;
  const saveEdit = () => {
    const t = editText.trim();
    setReview(insight.id, { editedInterpretation: t && t !== insight.interpretation ? t : undefined });
    setEditing(false);
    setDraft(null);
  };
  const transcript = open ? tOf(open.participantId) : null;
  const opener = (q: Quote) => (tOf(q.participantId)?.text ? () => setOpen(q) : undefined);

  return (
    <Shell>
      <div className="row" style={{ gap: 28 }}>
        <section aria-label="Queue" style={{ flex: "1 1 260px", maxWidth: 320, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ fontSize: 26, marginBottom: 6 }}>To review</h2>
          {a.insights.map((i) => {
            const st = reviewOf(s, i.id).status;
            const on = i.id === insight.id;
            return (
              <Link
                key={i.id}
                href={`/project/insights/${i.id}`}
                aria-current={on ? "page" : undefined}
                style={{ textDecoration: "none", display: "block", border: "3px solid var(--ink)", borderRadius: 16, padding: "12px 14px", background: on ? "var(--yellow)" : "var(--white)", boxShadow: on ? "4px 4px 0 var(--ink)" : "none", opacity: st === "pending" || on ? 1 : 0.7 }}
              >
                <div style={{ fontWeight: 700, lineHeight: 1.3 }}>{i.title}</div>
                <div className="small" style={{ marginTop: 4, display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>{i.participants.length} {i.participants.length === 1 ? "person" : "people"}</span>
                  {st !== "pending" && <strong>{STATUS[st]}</strong>}
                </div>
              </Link>
            );
          })}
        </section>

        <section aria-label="Insight" style={{ flex: "3 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 22 }}>
          <div>
            <Link href="/project" style={{ fontWeight: 700, fontSize: 14 }}>← Back to overview</Link>
            <h1 style={{ margin: "10px 0 0", fontSize: 42, lineHeight: 1.05, letterSpacing: "-0.02em" }}>{insight.title}</h1>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
              <GroupPill group={insight.mainGroup} />
              <span className="pill">{insight.participants.length} of {N} people</span>
              <span className="pill" style={CONF[insight.confidence]}>{insight.confidence} confidence</span>
              {r.status !== "pending" && <span className="pill" style={{ background: "var(--paper)" }}>{STATUS[r.status]}</span>}
            </div>
          </div>

          <div className="ai">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div className="eyebrow">AI interpretation</div>
              {!editing && (
                <button type="button" className="btn sm" style={{ border: "2px solid var(--ink)", gap: 6, padding: "0 14px" }} onClick={() => setEditing(true)}>
                  {Icon.pencil}Edit
                </button>
              )}
            </div>
            <p style={{ margin: "8px 0 0", lineHeight: 1.55, fontSize: 16 }}>{insight.interpretation}</p>
          </div>

          {(editing || r.editedInterpretation) && (
            <div className="mine">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <label htmlFor="edit" className="eyebrow">Your interpretation</label>
                {!editing && <button type="button" className="linkbtn small" onClick={() => setEditing(true)}>Edit</button>}
              </div>
              {editing ? (
                <>
                  <textarea id="edit" className="textarea on-white" rows={4} value={editText} onChange={(e) => setDraft(e.target.value)} autoFocus />
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button type="button" className="btn sm blue" onClick={saveEdit}>Save</button>
                    <button type="button" className="btn sm" onClick={() => { setEditing(false); setDraft(null); }}>Cancel</button>
                  </div>
                </>
              ) : (
                <p style={{ margin: 0, lineHeight: 1.55, fontSize: 16 }}>{r.editedInterpretation}</p>
              )}
            </div>
          )}

          <details className="toggle solid">
            <summary>
              <span className="toggle-title">What they said</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontWeight: 700 }}>
                {support.length} for · {counter.length} against {Icon.chevron}
              </span>
            </summary>
            <div className="toggle-body">
              {shown.map((q) => <QuoteLine key={q.id} q={q} fileName={tOf(q.participantId)?.fileName} onOpen={opener(q)} />)}
              {support.length > 3 && (
                <button type="button" className="linkbtn" style={{ alignSelf: "flex-start", fontSize: 14 }} onClick={() => setShowAll(!showAll)}>
                  {showAll ? "Show fewer" : `Show all ${support.length}`}
                </button>
              )}
              {counter.map((q) => <QuoteLine key={q.id} q={q} fileName={tOf(q.participantId)?.fileName} onOpen={opener(q)} against />)}
            </div>
          </details>

          <WebPanel insight={insight} />

          <div className="mine">
            <label htmlFor="note" className="eyebrow">Your note</label>
            <textarea
              id="note" className="textarea on-white" rows={3}
              placeholder="Agree, disagree, or add what you noticed in your conversations…"
              value={r.note ?? ""}
              onChange={(e) => setReview(insight.id, { note: e.target.value })}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
            <button type="button" className="btn lg blue" style={{ height: 52 }} aria-pressed={r.status === "accepted"} onClick={() => decide("accepted")}>Accept</button>
            <button type="button" className="btn lg" style={{ height: 52 }} aria-pressed={r.status === "rejected"} onClick={() => decide("rejected")}>Reject</button>
            <button type="button" className="btn lg dashed" style={{ height: 52 }} aria-pressed={r.status === "needs_research"} onClick={() => decide("needs_research")}>Needs more research</button>
          </div>
        </section>
      </div>

      <TranscriptDialog
        open={!!open && !!transcript?.text}
        onClose={() => setOpen(null)}
        title={transcript ? `${transcript.id} · ${transcript.fileName}` : ""}
        text={transcript?.text ?? ""}
        highlight={open ? { start: open.start, length: open.text.length } : undefined}
      />
    </Shell>
  );
}

function goNext(s: State, current: string): string | null {
  const list = s.analysis?.insights ?? [];
  const idx = list.findIndex((i) => i.id === current);
  const rest = [...list.slice(idx + 1), ...list.slice(0, idx)];
  return rest.find((i) => reviewOf(s, i.id).status === "pending")?.id ?? null;
}
