"use client";

import Link from "next/link";
import { useState } from "react";
import { GroupBar, Shell, useGuard } from "@/components/ui";
import { quoteIndex, stepCounts } from "@/lib/analysis";
import { reviewOf, setReview } from "@/lib/store";
import { GROUPS, GROUP_ORDER } from "@/lib/types";

export default function DashboardPage() {
  const { s, ready } = useGuard((st) => !!st.analysis, "/project/new");
  const [allContra, setAllContra] = useState(false);
  if (!ready || !s.analysis) return <Shell>{null}</Shell>;

  const a = s.analysis;
  const N = s.transcripts.length;
  const quotes = quoteIndex(s.notes);
  const steps = stepCounts(s.notes);
  const maxStep = Math.max(1, N);
  const would = steps.find((x) => x.key === "wouldTry")!.n;
  const paid = steps.find((x) => x.key === "paid")!.n;

  const counts = { accepted: 0, rejected: 0, needs_research: 0, pending: 0 };
  a.insights.forEach((i) => counts[reviewOf(s, i.id).status]++);
  const total = a.insights.length || 1;
  const next = a.insights.find((i) => reviewOf(s, i.id).status === "pending");

  const contras = allContra ? a.contradictions : a.contradictions.slice(0, 1);
  const research = a.insights.filter((i) => reviewOf(s, i.id).status === "needs_research");

  return (
    <Shell>
      <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 18 }}>
        <h1 className="h1">What {N} conversations<br />are telling you</h1>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link href="/project/new" className="btn">Add conversations</Link>
          <Link href="/project/decisions" className="btn blue">Export findings</Link>
        </div>
      </header>

      <div className="row">
        <section aria-label="Evidence by theme" className="card" style={{ flex: "3 1 560px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
            <h2 className="h2">Evidence by theme</h2>
            <span style={{ display: "inline-flex", gap: 14, fontSize: 13, fontWeight: 500, flexWrap: "wrap" }}>
              {GROUP_ORDER.map((g) => (
                <span key={g} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: GROUPS[g].bg, border: "2px solid var(--ink)" }} />
                  {GROUPS[g].label}
                </span>
              ))}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 4 }}>
            {a.insights.map((i) => (
              <Link key={i.id} href={`/project/insights/${i.id}`} className="theme-row">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
                  <span className="theme-name" style={{ fontWeight: 700, lineHeight: 1.3 }}>{i.title}</span>
                  <span style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 16, whiteSpace: "nowrap" }}>{i.participants.length} of {N} people</span>
                </div>
                <div style={{ marginTop: 8 }}><GroupBar groups={i.groups} total={N} /></div>
              </Link>
            ))}
          </div>
        </section>

        <section aria-label="Interest versus commitment" className="card" style={{ flex: "2 1 320px" }}>
          <h2 className="h2" style={{ lineHeight: 1.1 }}>Interest vs. commitment</h2>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 14, height: 220, borderBottom: "3px solid var(--ink)", padding: "0 4px" }}>
            {steps.map((f) => (
              <div key={f.key} style={{ flex: "1 1 0", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", gap: 6 }}>
                <span style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 22 }}>{f.n}</span>
                <div
                  title={`${f.label}: ${f.n} of ${N}`}
                  style={{ width: "100%", height: `${Math.round((f.n / maxStep) * 78)}%`, minHeight: f.n ? 6 : 0, background: "var(--blue)", border: f.n ? "3px solid var(--ink)" : 0, borderBottom: 0, borderRadius: "10px 10px 0 0" }}
                />
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 14, padding: "0 4px", marginTop: -6 }}>
            {steps.map((f) => (
              <span key={f.key} style={{ flex: "1 1 0", textAlign: "center", fontSize: 13, fontWeight: 500, lineHeight: 1.3 }}>{f.label}</span>
            ))}
          </div>
          <div style={{ background: "var(--paper)", border: "3px solid var(--ink)", borderRadius: 16, padding: "14px 16px", lineHeight: 1.45, fontSize: 14 }}>
            <strong>Reality check:</strong> {would} {would === 1 ? "person" : "people"} said they&apos;d try a solution.{" "}
            {paid === 0 ? "No one has paid for help." : `Only ${paid} ${paid === 1 ? "has" : "have"} paid for help.`} Interest isn&apos;t demand yet.
          </div>
        </section>
      </div>

      <div className="row">
        <section aria-label="Contradictions" className="card" style={{ flex: "1 1 320px", gap: 14 }}>
          <h2 className="h2">Contradictions</h2>
          {a.contradictions.length === 0 && <div style={{ fontWeight: 700 }}>None found.</div>}
          {contras.map((c) => {
            const qa = quotes.get(c.sideA[0]);
            const qb = quotes.get(c.sideB[0]);
            return (
              <div key={c.id} className="stack" style={{ gap: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{c.question}</div>
                {qa && <div style={{ background: "var(--paper)", border: "3px solid var(--ink)", borderRadius: "16px 16px 16px 4px", padding: "12px 14px", lineHeight: 1.45 }}><strong>{qa.participantId}</strong> &ldquo;{qa.text}&rdquo;</div>}
                {qb && <div style={{ background: "var(--ink)", color: "#fff", border: "3px solid var(--ink)", borderRadius: "16px 16px 4px 16px", padding: "12px 14px", lineHeight: 1.45 }}><strong>{qb.participantId}</strong> &ldquo;{qb.text}&rdquo;</div>}
                {allContra && c.whyItMatters && (
                  <div className="ai" style={{ padding: "10px 14px", borderRadius: 14 }}>
                    <div className="eyebrow">AI interpretation</div>
                    <div style={{ marginTop: 4, lineHeight: 1.45 }}>{c.whyItMatters}</div>
                  </div>
                )}
              </div>
            );
          })}
          {a.contradictions.length > 0 && (
            <button type="button" className="linkbtn" style={{ alignSelf: "flex-start" }} onClick={() => setAllContra(!allContra)}>
              {allContra ? "Show less" : a.contradictions.length > 1 ? `See ${a.contradictions.length - 1} more` : "Why it matters"}
            </button>
          )}
        </section>

        <section aria-label="Research gaps" className="card" style={{ flex: "1 1 320px", gap: 14 }}>
          <h2 className="h2">Still unknown</h2>
          {research.map((i) => (
            <Link key={i.id} href={`/project/insights/${i.id}`} className="inner" style={{ background: "var(--paper)", textDecoration: "none", display: "block" }}>
              <div style={{ fontWeight: 800 }}>{i.title}</div>
              {(i.followUp || i.researchGap) && <div style={{ fontSize: 14, marginTop: 6 }}>{i.followUp ? <>Ask next: &ldquo;{i.followUp.replace(/^"|"$/g, "")}&rdquo;</> : i.researchGap}</div>}
            </Link>
          ))}
          {a.gaps.map((g) => (
            <div key={g.id} className="inner" style={{ background: "var(--paper)" }}>
              <div style={{ fontWeight: 800 }}>{g.question}</div>
              {g.followUp && <div style={{ fontSize: 14, marginTop: 6 }}>Ask next: &ldquo;{g.followUp.replace(/^"|"$/g, "")}&rdquo;</div>}
            </div>
          ))}
        </section>

        <section aria-label="Review queue" className="card" style={{ flex: "1 1 320px", gap: 14 }}>
          <h2 className="h2">Your review</h2>
          <div
            className="track" role="img"
            aria-label={`${counts.accepted} accepted, ${counts.needs_research} need more research, ${counts.rejected} rejected, ${counts.pending} waiting`}
          >
            {([["accepted", "var(--blue)", "Accepted"], ["needs_research", "var(--mint)", "Needs more research"], ["rejected", "var(--ink)", "Rejected"]] as const).map(([k, bg, label]) =>
              counts[k] ? <span key={k} title={`${label}: ${counts[k]}`} style={{ width: `${(counts[k] / total) * 100}%`, background: bg, borderRight: "2px solid var(--ink)" }} /> : null,
            )}
          </div>
          {next ? (
            <div style={{ background: "var(--paper)", border: "3px solid var(--ink)", borderRadius: 16, padding: 14, lineHeight: 1.45 }}>
              <span className="pill" style={{ background: "var(--blue)", color: "#fff", border: 0, fontSize: 12 }}>AI interpretation</span>
              <div style={{ fontWeight: 800, fontSize: 17, marginTop: 8 }}>{next.title}</div>
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                <button type="button" className="btn sm blue" onClick={() => setReview(next.id, { status: "accepted" })}>Accept</button>
                <Link href={`/project/insights/${next.id}?edit=1`} className="btn sm">Edit</Link>
                <button type="button" className="btn sm" onClick={() => setReview(next.id, { status: "rejected" })}>Reject</button>
                <Link href={`/project/insights/${next.id}`} className="btn sm">See evidence</Link>
              </div>
            </div>
          ) : (
            <Link href="/project/decisions" className="btn blue">Record your decisions</Link>
          )}
        </section>
      </div>
    </Shell>
  );
}
