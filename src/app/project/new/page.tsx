"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon, Shell, TranscriptDialog } from "@/components/ui";
import { getState, hasOwnWork, resetAll, setState, useStore } from "@/lib/store";
import { anonymise } from "@/lib/anonymise";
import { ACCEPT, readTranscript } from "@/lib/files";
import { byPid } from "@/lib/analysis";
import type { ProjectInfo, Transcript } from "@/lib/types";

const SAMPLE = {
  project: {
    name: "Startup Security Discovery",
    problem: "Small startups ship code with security gaps because no one on the team owns security.",
    building: "A tool that finds and explains security gaps in plain language, without needing a security team.",
    audience: "Founders and CTOs of startups with under 20 people",
    objective: "How early-stage startups currently approach application security, and whether they spend money on it.",
    isSample: true,
  } satisfies ProjectInfo,
  files: [
    "interview_fintech_cto.txt",
    "conversation_healthtech_founder.txt",
    "interview_saas_cofounder.txt",
    "conversation_edtech_cto.txt",
    "interview_marketplace_founder.txt",
    "conversation_devtools_cto.txt",
  ],
};

const FIELDS: { k: keyof Omit<ProjectInfo, "isSample">; label: string; rows?: number }[] = [
  { k: "name", label: "Project name" },
  { k: "problem", label: "The problem you're solving", rows: 3 },
  { k: "building", label: "What you're building", rows: 3 },
  { k: "audience", label: "Who it's for" },
  { k: "objective", label: "What do you want to learn?", rows: 2 },
];

function nextId(ts: Transcript[]) {
  const max = ts.reduce((m, t) => Math.max(m, Number(t.id.slice(1))), 0);
  return `P${max + 1}`;
}

async function loadSamples(): Promise<string | null> {
  try {
    const texts = await Promise.all(
      SAMPLE.files.map((f) => fetch(`/samples/${f}`).then((r) => {
        if (!r.ok) throw new Error(f);
        return r.text();
      })),
    );
    resetAll();
    const transcripts = texts.map((raw, i) => {
      const id = `P${i + 1}`;
      const a = anonymise(raw, id);
      return { id, fileName: SAMPLE.files[i], text: a.text, namesReplaced: a.namesReplaced, suspicious: a.suspicious };
    });
    setState({ project: SAMPLE.project, transcripts });
    return null;
  } catch (e) {
    return `Could not load sample ${(e as Error).message}`;
  }
}

// Landing links: ?sample=1 opens the sample project, ?fresh=1 an empty one.
// Neither silently replaces a project holding the founder's own work.
function EntryParam({ loaded, onError }: { loaded: boolean; onError: (e: string) => void }) {
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    if (!loaded) return;
    const sample = params.get("sample") === "1";
    const fresh = params.get("fresh") === "1";
    if (!sample && !fresh) return;
    router.replace("/project/new");
    const s = getState();
    const own = hasOwnWork(s);
    if (sample) {
      if (own && !window.confirm("Replace your current project with the sample project?")) return;
      loadSamples().then((err) => err && onError(err));
    } else if (s.project.isSample || !own || window.confirm("Start a new project? Your current project will be deleted.")) {
      if (s.project.isSample || own) resetAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);
  return null;
}

export default function SetupPage() {
  const s = useStore();
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);

  const p = s.project;
  const setP = (k: keyof ProjectInfo, v: string) => setState((st) => ({ project: { ...st.project, [k]: v } }));

  async function addFiles(list: FileList | File[]) {
    setBusy(true);
    const errs: string[] = [];
    for (const f of Array.from(list)) {
      try {
        const raw = await readTranscript(f);
        if (raw.length < 50) throw new Error("No text found");
        const ts = getState().transcripts;
        const id = nextId(ts);
        const a = anonymise(raw, id);
        setState({ transcripts: [...ts, { id, fileName: f.name, text: a.text, namesReplaced: a.namesReplaced, suspicious: a.suspicious }] });
      } catch (e) {
        errs.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    setErrors(errs);
    setBusy(false);
  }

  function remove(id: string) {
    setState((st) => {
      const notes = { ...st.notes };
      delete notes[id];
      return { transcripts: st.transcripts.filter((t) => t.id !== id), notes };
    });
  }

  function removeAll() {
    setState((st) => ({ transcripts: [], notes: {}, synth: null, project: { ...st.project, isSample: false } }));
  }

  async function useSamples() {
    if (hasOwnWork(getState()) && !window.confirm("Replace your current project with the sample project?")) return;
    setBusy(true);
    setErrors([]);
    const err = await loadSamples();
    if (err) setErrors([err]);
    setBusy(false);
  }

  function start() {
    setState({ run: { status: "idle", stage: null } });
    router.push("/project/analysing");
  }

  const ts = [...s.transcripts].sort((a, b) => byPid(a.id, b.id));
  const open = ts.find((t) => t.id === viewing);
  const canRun = ts.length >= 2 && p.name.trim() && s.run.status !== "running" && s.run.status !== "waiting";

  return (
    <Shell>
      <Suspense fallback={null}><EntryParam loaded={s.loaded} onError={(e) => setErrors([e])} /></Suspense>
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <h1 className="h1">{s.analysis ? "Conversations" : "New research project"}</h1>
        {p.isSample && <span className="pill" style={{ fontSize: 15, padding: "4px 14px" }}>Sample</span>}
      </div>

      <div className="row">
        <section aria-label="Project details" className="card" style={{ flex: "1 1 340px", gap: 18 }}>
          <h2 className="h2">Your startup</h2>
          {FIELDS.map((f) => (
            <div className="field" key={f.k}>
              <label htmlFor={`p-${f.k}`}>{f.label}</label>
              {f.rows ? (
                <textarea id={`p-${f.k}`} className="textarea" rows={f.rows} value={p[f.k] ?? ""} onChange={(e) => setP(f.k, e.target.value)} />
              ) : (
                <input id={`p-${f.k}`} className="input" value={p[f.k] ?? ""} onChange={(e) => setP(f.k, e.target.value)} />
              )}
            </div>
          ))}
        </section>

        <section aria-label="Conversations" className="card" style={{ flex: "1.3 1 420px", gap: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <h2 className="h2">Conversations</h2>
            <button type="button" className="btn sm lilac" onClick={useSamples} disabled={busy}>Use sample interviews</button>
          </div>

          <label
            htmlFor="files"
            className={`drop${over ? " over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}
          >
            {Icon.upload}
            <span style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 22 }}>{busy ? "Reading…" : "Drop transcripts here"}</span>
            <span style={{ fontWeight: 500 }}>or click to choose files · TXT or DOCX</span>
            <input
              id="files" type="file" multiple accept={ACCEPT} className="sr-only"
              onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }}
            />
          </label>

          {errors.length > 0 && (
            <div className="error" role="alert">
              {errors.map((e) => <div key={e}>{e}</div>)}
            </div>
          )}

          {ts.length > 0 && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                <span style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 20 }}>{ts.length} {ts.length === 1 ? "file" : "files"} added</span>
                <button type="button" className="linkbtn" style={{ fontSize: 14 }} onClick={removeAll}>Remove all</button>
              </div>
              <div className="files-list">
                {ts.map((t) => {
                  const read = !!s.notes[t.id];
                  const gone = !t.text && !read;
                  return (
                    <div className="file" key={t.id}>
                      <span className="pid" style={{ background: "var(--blue)", color: "#fff", width: 40, height: 40, borderRadius: 10, fontSize: 13 }}>{t.id}</span>
                      {t.text ? (
                        <button type="button" className="file-name linkbtn" style={{ textAlign: "left", textDecoration: "none" }} title={`Open ${t.fileName}`} onClick={() => setViewing(t.id)}>{t.fileName}</button>
                      ) : (
                        <span className="file-name" title={t.fileName}>{t.fileName}</span>
                      )}
                      {t.suspicious && <span className="pill" style={{ background: "var(--coral)" }}>Contains instructions</span>}
                      <span className="pill" style={{ background: gone ? "var(--coral)" : read ? "var(--blue)" : "var(--mint)", color: read && !gone ? "#fff" : undefined }}>
                        {gone ? "Add again" : read ? "Read" : "Ready"}
                      </span>
                      <button type="button" className="iconbtn" aria-label={`Remove ${t.fileName}`} onClick={() => remove(t.id)}>{Icon.close}</button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <div className="notice">
            {Icon.lock}
            <span>Names are replaced with participant IDs. Results are saved in this browser only, and transcripts aren&apos;t kept.</span>
          </div>
        </section>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="button" className="btn xl blue" onClick={start} disabled={!canRun}>
          {ts.length < 2 ? "Add at least 2 conversations" : !p.name.trim() ? "Name your project" : `Analyse ${ts.length} conversations`}
          {Icon.arrow}
        </button>
      </div>
      <TranscriptDialog
        open={!!open}
        onClose={() => setViewing(null)}
        title={open ? `${open.id} · ${open.fileName}` : ""}
        text={open?.text ?? ""}
      />
    </Shell>
  );
}

