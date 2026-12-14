"use client";

// One project at a time, saved in this browser only.
// - localStorage: project details, anonymised notes, insights, reviews, notes,
//   conclusions, web findings and usage logs. Never raw transcripts.
// - sessionStorage: anonymised transcript text, for this tab session only.
// If storage is unavailable or full, the app keeps working in memory.

import { useSyncExternalStore } from "react";
import type {
  Analysis, CallLog, Decisions, ParticipantNotes, ProjectInfo, Review, RunState, SearchLog,
  Transcript, WebResearch,
} from "./types";
import type { SynthesisOut } from "./schemas";

export interface State {
  loaded: boolean;
  project: ProjectInfo;
  transcripts: Transcript[];
  notes: Record<string, ParticipantNotes>;
  /** Cached per-group comparison results, so a retry doesn't redo finished groups. */
  synth: { key: string; batches: (SynthesisOut | null)[] } | null;
  analysis: Analysis | null;
  reviews: Record<string, Review>;
  decisions: Decisions;
  web: Record<string, WebResearch>;
  /** Proposed or edited searches not yet run, per insight. */
  webQueries: Record<string, string[]>;
  log: CallLog[];
  searchLog: SearchLog[];
  run: RunState;
  /** False when saving failed; the session still works. */
  storageOk: boolean;
}

const LOCAL_KEY = "signalcheck.project.v2";
const SESSION_KEY = "signalcheck.transcripts.v2";

export const EMPTY_PROJECT: ProjectInfo = { name: "", problem: "", building: "", audience: "", objective: "" };

export const EMPTY: State = {
  loaded: false,
  project: EMPTY_PROJECT,
  transcripts: [],
  notes: {},
  synth: null,
  analysis: null,
  reviews: {},
  decisions: { learned: "", next: "", deciding: "", assumptions: [] },
  web: {},
  webQueries: {},
  log: [],
  searchLog: [],
  run: { status: "idle", stage: null },
  storageOk: true,
};

let state: State = EMPTY;
const listeners = new Set<() => void>();

function readJson(store: Storage, key: string) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function readProject(p: Record<string, unknown> | undefined): ProjectInfo {
  if (!p) return EMPTY_PROJECT;
  return {
    name: String(p.name ?? ""),
    problem: String(p.problem ?? ""),
    building: String(p.building ?? ""),
    audience: String(p.audience ?? ""),
    objective: String(p.objective ?? ""),
    isSample: !!p.isSample,
  };
}

function load() {
  if (state.loaded || typeof window === "undefined") return;
  let saved: Partial<State> | null = null;
  let texts: Record<string, string> = {};
  try {
    saved = readJson(localStorage, LOCAL_KEY);
    texts = readJson(sessionStorage, SESSION_KEY) ?? {};
  } catch {
    // Storage blocked: start empty.
  }
  const s: State = { ...EMPTY, ...(saved ?? {}), loaded: true, storageOk: true };
  s.project = readProject(saved?.project as Record<string, unknown> | undefined);
  s.transcripts = (s.transcripts ?? []).map((t) => ({ ...t, text: texts[t.id] ?? "" }));
  s.notes = Object.fromEntries(
    Object.entries(s.notes ?? {}).map(([k, n]) => [k, { ...n, steps: n.steps ?? {} }]),
  );
  // A run interrupted by closing the page is resumed from the analysis screen.
  state = s;
}

let timer: ReturnType<typeof setTimeout> | null = null;

function persistNow() {
  timer = null;
  if (typeof window === "undefined") return;
  let ok = true;
  try {
    const { loaded: _l, storageOk: _o, transcripts, ...rest } = state;
    void _l; void _o;
    const meta = transcripts.map((t) => ({ ...t, text: "" }));
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...rest, transcripts: meta }));
  } catch {
    ok = false;
  }
  try {
    const texts = Object.fromEntries(state.transcripts.filter((t) => t.text).map((t) => [t.id, t.text]));
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(texts));
  } catch {
    ok = false;
  }
  if (ok !== state.storageOk) {
    state = { ...state, storageOk: ok };
    listeners.forEach((l) => l());
  }
}

function schedulePersist() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(persistNow, 250);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (timer) {
      clearTimeout(timer);
      persistNow();
    }
  });
}

export function getState(): State {
  load();
  return state;
}

export function setState(update: Partial<State> | ((s: State) => Partial<State>)) {
  load();
  const patch = typeof update === "function" ? update(state) : update;
  state = { ...state, ...patch };
  schedulePersist();
  listeners.forEach((l) => l());
}

/** Delete project: clears everything for this project from memory and storage. */
export function resetAll() {
  if (timer) clearTimeout(timer);
  timer = null;
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {}
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {}
  state = { ...EMPTY, loaded: true };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore(): State {
  return useSyncExternalStore(subscribe, getState, () => EMPTY);
}

export function setReview(id: string, patch: Partial<Review>) {
  setState((s) => ({
    reviews: { ...s.reviews, [id]: { ...(s.reviews[id] ?? { status: "pending" }), ...patch } },
  }));
}

export function reviewOf(s: State, id: string): Review {
  return s.reviews[id] ?? { status: "pending" };
}

/** True when the project holds the founder's own work (not empty, not the sample). */
export function hasOwnWork(s: State) {
  return !s.project.isSample && (s.transcripts.length > 0 || !!s.analysis || !!s.project.name.trim());
}
