"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { resetAll, reviewOf, useStore, type State } from "@/lib/store";
import { cancelRun } from "@/lib/pipeline";
import { EVIDENCE, GROUPS, groupOf, type EvidenceGroup, type Quote } from "@/lib/types";

export function Mark() {
  return (
    <span className="brand-mark">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFD23F" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 12h3l3-7 4 14 3-7h5" />
      </svg>
    </span>
  );
}

export function Brand() {
  return (
    <Link href="/" className="brand">
      <Mark />
      <span className="brand-name">SignalCheck</span>
    </Link>
  );
}

export const Icon = {
  upload: (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
  ),
  close: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
  ),
  lock: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
  ),
  arrow: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
  ),
  clock: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
  ),
  chevron: (
    <svg className="chev" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
  ),
  pencil: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" /></svg>
  ),
};

export function pendingCount(s: State) {
  return s.analysis?.insights.filter((i) => reviewOf(s, i.id).status === "pending").length ?? 0;
}

export function Shell({ children }: { children: ReactNode }) {
  const s = useStore();
  const path = usePathname();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const has = !!s.analysis;
  const waiting = pendingCount(s);

  const nav = [
    { href: "/project", label: "Overview", on: path === "/project" || path === "/project/analysing", disabled: !has && s.run.status === "idle" },
    { href: "/project/new", label: "Conversations", on: path === "/project/new" },
    { href: "/project/insights", label: "Review insights", on: path.startsWith("/project/insights"), disabled: !has, badge: has ? waiting : 0 },
    { href: "/project/decisions", label: "Decisions & export", on: path === "/project/decisions", disabled: !has },
  ];

  const wipe = () => {
    cancelRun();
    resetAll();
    setConfirming(false);
    router.push("/");
  };

  const hasProject = s.transcripts.length > 0 || !!s.project.name || has;

  return (
    <div className="shell">
      <nav aria-label="Project" className="side">
        <Brand />
        {s.project.name && (
          <div className="side-project">
            <div className="eyebrow" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              Project
              {s.project.isSample && <span className="pill" style={{ fontSize: 11, padding: "0 8px" }}>Sample</span>}
            </div>
            <div style={{ fontWeight: 700, marginTop: 4, lineHeight: 1.3 }}>{s.project.name}</div>
          </div>
        )}
        <div className="side-nav">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={n.on ? "page" : undefined} aria-disabled={n.disabled || undefined}>
              {n.label}
              {!!n.badge && <span className="badge">{n.badge}</span>}
            </Link>
          ))}
        </div>
        {hasProject && (
          <div className="side-foot stack" style={{ gap: 10 }}>
            {!s.storageOk && <span className="pill" style={{ alignSelf: "flex-start", background: "var(--coral)" }}>Not saved in this browser</span>}
            {confirming ? (
              <div className="inner" style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12 }} role="group" aria-label="Confirm delete">
                <strong>Delete this project?</strong>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn sm coral" onClick={wipe} style={{ flex: 1 }}>Delete</button>
                  <button type="button" className="btn sm" onClick={() => setConfirming(false)} style={{ flex: 1 }}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn sm" onClick={() => setConfirming(true)} style={{ width: "100%" }}>
                Delete project
              </button>
            )}
          </div>
        )}
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

export function useGuard(ok: (s: State) => boolean, redirect: string) {
  const s = useStore();
  const router = useRouter();
  const pass = s.loaded && ok(s);
  useEffect(() => {
    if (s.loaded && !ok(s)) router.replace(redirect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.loaded, pass]);
  return { s, ready: pass };
}

export function GroupPill({ group }: { group: EvidenceGroup }) {
  const g = GROUPS[group];
  return <span className="pill" style={{ background: g.bg, color: g.fg }}>{g.label}</span>;
}

/** Stacked bar of evidence groups. Widths are count / total conversations. */
export function GroupBar({ groups, total, height = 30 }: { groups: Record<EvidenceGroup, number>; total: number; height?: number }) {
  const segs = (["doing", "would", "against"] as EvidenceGroup[]).filter((g) => groups[g] > 0);
  return (
    <div className="track" style={{ height }}>
      {segs.map((g) => (
        <span
          key={g}
          title={`${GROUPS[g].label}: ${groups[g]}`}
          style={{ width: `${(groups[g] / Math.max(1, total)) * 100}%`, background: GROUPS[g].bg, borderRight: "2px solid var(--ink)" }}
        />
      ))}
    </div>
  );
}

export function QuoteLine({
  q, fileName, onOpen, against,
}: { q: Quote; fileName?: string; onOpen?: () => void; against?: boolean }) {
  const g = GROUPS[groupOf(q.type)];
  return (
    <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
      <span
        className="pid"
        style={against ? { background: "var(--white)" } : { background: g.bg, color: g.fg }}
        title={EVIDENCE[q.type].label}
      >
        {q.participantId}
      </span>
      <div style={{ flex: "1 1 auto", minWidth: 0 }}>
        {against && <div className="eyebrow">Against this finding</div>}
        <div style={{ fontSize: 16, lineHeight: 1.5, marginTop: against ? 2 : 0 }}>&ldquo;{q.text}&rdquo;</div>
        <div className="small muted" style={{ marginTop: 4 }}>
          {fileName ?? q.participantId}
          {onOpen && (
            <>
              {" · "}
              <button type="button" className="linkbtn small" onClick={onOpen}>Open transcript</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function TranscriptDialog({
  open, onClose, title, text, highlight,
}: { open: boolean; onClose: () => void; title: string; text: string; highlight?: { start: number; length: number } }) {
  const ref = useRef<HTMLDialogElement>(null);
  const markRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      markRef.current?.scrollIntoView({ block: "center" });
    }
    if (!open && d.open) d.close();
  }, [open, highlight?.start]);

  const h = highlight;
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-label={title}>
      <div className="sheet-head">
        <h2 style={{ fontSize: 22 }}>{title}</h2>
        <button type="button" className="iconbtn" onClick={onClose} aria-label="Close">{Icon.close}</button>
      </div>
      <div className="sheet-body">
        {h ? (
          <>
            {text.slice(0, h.start)}
            <mark ref={markRef}>{text.slice(h.start, h.start + h.length)}</mark>
            {text.slice(h.start + h.length)}
          </>
        ) : (
          text
        )}
      </div>
    </dialog>
  );
}
