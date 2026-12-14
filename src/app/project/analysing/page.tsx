"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, Shell, useGuard } from "@/components/ui";
import { cancelRun, isRunning, runPipeline } from "@/lib/pipeline";

type St = "done" | "active" | "wait" | "error";
const STAGE_LOOK: Record<St, { bg: string; mark: string; pill: string; label: string }> = {
  done: { bg: "var(--mint)", mark: "✓", pill: "var(--mint)", label: "Done" },
  active: { bg: "var(--yellow)", mark: "…", pill: "var(--yellow)", label: "In progress" },
  wait: { bg: "var(--white)", mark: "", pill: "var(--white)", label: "Waiting" },
  error: { bg: "var(--coral)", mark: "!", pill: "var(--coral)", label: "Stopped" },
};

export default function AnalysingPage() {
  const { s, ready } = useGuard((st) => st.transcripts.length >= 2, "/project/new");
  const [now, setNow] = useState(0);

  // Start, or resume after a reload. Finished conversations are not re-read.
  useEffect(() => {
    if (!ready) return;
    const st = s.run.status;
    if (st === "idle" || ((st === "running" || st === "waiting") && !isRunning())) runPipeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (!s.run.waitUntil) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [s.run.waitUntil]);

  if (!ready) return <Shell>{null}</Shell>;

  const ts = s.transcripts;
  const N = ts.length;
  const run = s.run;
  const live = run.status === "running" || run.status === "waiting";
  const stopped = run.status === "error" || run.status === "cancelled";
  const done = ts.filter((t) => s.notes[t.id]).length;
  const statements = Object.values(s.notes).reduce((n, x) => n + x.quotes.length, 0);
  const names = ts.reduce((n, t) => n + t.namesReplaced, 0);
  const isDone = run.status === "done" && !!s.analysis;

  const order = ["extract", "synthesize", "verify", "build"] as const;
  const at = isDone ? order.length : run.stage ? order.indexOf(run.stage) : 0;
  const stageState = (i: number): St => (i < at ? "done" : i === at ? (stopped ? "error" : live ? "active" : "wait") : "wait");

  const v = s.analysis?.verification;
  const cmp = run.compare;
  const compareDetail =
    cmp && cmp.total > 1 && run.stage === "synthesize"
      ? cmp.done < cmp.total - 1 ? `Group ${Math.min(cmp.done + 1, cmp.total - 1)} of ${cmp.total - 1}` : "Combining groups"
      : "Themes and contradictions across all conversations";
  const stages: { title: string; detail: string; st: St }[] = [
    { title: "Extracting conversation text", detail: `${N} transcripts, ${names} names replaced with IDs`, st: "done" },
    { title: "Finding and sorting customer statements", detail: `${done} of ${N} conversations done`, st: stageState(0) },
    { title: "Comparing conversations", detail: compareDetail, st: stageState(1) },
    { title: "Checking every quote against its source", detail: v && isDone ? `${v.passed} of ${v.checked} cited quotes confirmed` : "Nothing shown unless it is in a transcript", st: stageState(2) },
    { title: "Building your dashboard", detail: "", st: stageState(3) },
  ];

  // Estimate from real request timings in this run.
  const ok = s.log.filter((l) => l.status === "ok" && (l.stage === "extract" || l.stage === "synthesize" || l.stage === "merge"));
  const avg = ok.length ? ok.reduce((n, l) => n + l.ms, 0) / ok.length : 0;
  const compareLeft = cmp ? cmp.total - cmp.done : Math.max(1, Math.ceil(N / 10) + (N > 10 ? 1 : 0));
  const remaining = run.stage === "extract" ? N - done + compareLeft : run.stage === "synthesize" ? compareLeft : 0;
  // Free-tier pacing dominates: roughly one request per 20s once limits bite.
  const perRequest = Math.max(avg + 2000, N > 6 ? 20000 : 0);
  const etaMin = avg && live && remaining ? Math.max(1, Math.round((remaining * perRequest) / 60000)) : null;
  const waitSec = run.waitUntil && now ? Math.max(0, Math.ceil((run.waitUntil - now) / 1000)) : null;

  return (
    <Shell>
      <div>
        <h1 className="h1">{isDone ? `Read your ${N} conversations` : `Reading your ${N} conversations`}</h1>
        {etaMin && <p style={{ margin: "10px 0 0", fontSize: 17 }}>About {etaMin} minute{etaMin > 1 ? "s" : ""} left.</p>}
      </div>

      <section aria-label="Conversations" className="card" style={{ padding: "22px 26px", gap: 14 }}>
        <span style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 40, lineHeight: 1 }}>
          {done} <span style={{ fontSize: 22 }}>of {N} conversations read</span>
        </span>
        <div
          role="progressbar" aria-valuemin={0} aria-valuemax={N} aria-valuenow={done} aria-label="Conversations read"
          style={{ height: 26, border: "3px solid var(--ink)", borderRadius: 999, background: "var(--sand)", overflow: "hidden" }}
        >
          <div style={{ height: "100%", width: `${(done / Math.max(1, N)) * 100}%`, background: "var(--blue)", borderRight: done && done < N ? "3px solid var(--ink)" : 0 }} />
        </div>
      </section>

      <section aria-label="Stages" className="card" style={{ padding: "10px 26px", gap: 0 }}>
        {stages.map((x, i) => {
          const l = STAGE_LOOK[x.st];
          return (
            <div key={x.title} style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 0", borderBottom: i === stages.length - 1 ? 0 : "2px solid var(--sand)" }}>
              <span style={{ width: 40, height: 40, borderRadius: 999, border: "3px solid var(--ink)", background: l.bg, display: "flex", alignItems: "center", justifyContent: "center", flex: "none", fontWeight: 800 }} aria-hidden="true">{l.mark}</span>
              <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 17 }}>{x.title}</div>
                {x.detail && <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>{x.detail}</div>}
              </div>
              <span className="pill" style={{ background: l.pill }}>{l.label}</span>
            </div>
          );
        })}
      </section>

      {run.status === "error" && (
        <div className="error" role="alert">
          <strong>Analysis stopped.</strong> {run.message}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        <div className="stat" style={{ flex: "1 1 260px", background: "var(--white)" }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Customer statements found so far</div>
          <div className="big" style={{ fontSize: 48 }}>{statements}</div>
        </div>
        {run.status === "waiting" && (
          <div role="status" style={{ flex: "2 1 380px", background: "var(--pale)", border: "3px solid var(--ink)", borderRadius: 20, padding: "18px 22px", display: "flex", alignItems: "center", gap: 14, lineHeight: 1.45 }}>
            {Icon.clock}
            <span>
              {run.message === "rate_limited"
                ? `Free AI limit reached. Retrying${waitSec != null ? ` in ${waitSec}s` : " shortly"}. Your results won't be affected.`
                : `Short pause between conversations to stay within free AI limits.${waitSec != null ? ` Resuming in ${waitSec}s.` : ""}`}
            </span>
          </div>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
        {live ? (
          <button type="button" className="linkbtn" onClick={cancelRun}>Cancel</button>
        ) : (
          <Link href="/project/new" style={{ fontWeight: 700 }}>Back to conversations</Link>
        )}
        {stopped ? (
          <button type="button" className="btn lg yellow" onClick={() => runPipeline()}>
            {run.status === "error" ? "Try again" : "Resume"}
          </button>
        ) : isDone ? (
          <Link href="/project" className="btn lg blue">See results {Icon.arrow}</Link>
        ) : (
          <span className="btn lg ghost" aria-disabled="true">See results when ready</span>
        )}
      </div>
    </Shell>
  );
}
