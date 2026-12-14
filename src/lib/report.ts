// Builds the exported report. Keeps three things apart: what customers said
// (verbatim quotes), what the AI interpreted, and what the founder concluded.

import type { State } from "./store";
import { reviewOf } from "./store";
import { byPid, quoteIndex } from "./analysis";
import { EVIDENCE, GROUPS, GROUP_ORDER, VERDICTS, type Insight, type Quote } from "./types";

export const SECTIONS = [
  "objective", "participants", "findings", "quotes", "contradictions",
  "web", "limitations", "questions", "conclusions", "usage",
] as const;
export type Section = (typeof SECTIONS)[number];

type Block =
  | { t: "h1" | "h2" | "h3" | "p"; text: string }
  | { t: "kv"; k: string; v: string }
  | { t: "quote"; text: string; src: string }
  | { t: "li"; text: string };

const KIND = { forum: "Forum", article: "Article", review: "Review", other: "Web page" } as const;

export interface ReportOpts {
  sections: Set<Section>;
  includeUnreviewed: boolean;
}

export function usage(s: State) {
  const calls = s.log.length;
  const ok = s.log.filter((l) => l.status === "ok").length;
  const prompt = s.log.reduce((n, l) => n + l.promptTokens, 0);
  const completion = s.log.reduce((n, l) => n + l.completionTokens, 0);
  const models = [...new Set(s.log.map((l) => l.model))];
  const limited = s.log.filter((l) => l.status === "rate_limited").length;
  const searches = s.searchLog.length;
  return { calls, ok, prompt, completion, total: prompt + completion, models, limited, searches };
}

function blocks(s: State, o: ReportOpts): Block[] {
  const a = s.analysis!;
  const q = quoteIndex(s.notes);
  const N = s.transcripts.length;
  const has = (x: Section) => o.sections.has(x);
  const file = (pid: string) => s.transcripts.find((t) => t.id === pid)?.fileName ?? pid;
  const out: Block[] = [{ t: "h1", text: `${s.project.name || "Discovery"}: customer discovery report` }];
  out.push({ t: "p", text: `Generated ${new Date().toLocaleString()} with SignalCheck. Quotes are verbatim from anonymised transcripts. AI interpretations and founder decisions are labelled separately.` });

  if (has("objective")) {
    out.push({ t: "h2", text: "Research objective" });
    out.push({ t: "kv", k: "The problem", v: s.project.problem || "-" });
    out.push({ t: "kv", k: "What we're building", v: s.project.building || "-" });
    out.push({ t: "kv", k: "What we wanted to learn", v: s.project.objective || "-" });
    out.push({ t: "kv", k: "Who it's for", v: s.project.audience || "-" });
  }

  if (has("participants")) {
    out.push({ t: "h2", text: `Participants (${N})` });
    [...s.transcripts].sort((x, y) => byPid(x.id, y.id)).forEach((t) =>
      out.push({ t: "li", text: `${t.id}: ${s.notes[t.id]?.context || "-"}` }),
    );
  }

  const quoteBlocks = (ids: string[]) =>
    ids.map((id) => q.get(id)).filter((x): x is Quote => !!x).map<Block>((x) => ({
      t: "quote", text: x.text, src: `${x.participantId}, ${EVIDENCE[x.type].label.toLowerCase()}, ${file(x.participantId)}`,
    }));

  const finding = (i: Insight) => {
    const r = reviewOf(s, i.id);
    const status = { pending: "Not yet reviewed", accepted: "Accepted by founder", rejected: "Rejected by founder", needs_research: "Founder: needs more research" }[r.status];
    out.push({ t: "h3", text: i.title });
    out.push({ t: "kv", k: "Status", v: `${status}${r.editedInterpretation ? " (with founder's edits)" : ""}` });
    out.push({ t: "kv", k: "Evidence", v: `${i.participants.length} of ${N} people (${GROUP_ORDER.filter((g) => i.groups[g]).map((g) => `${GROUPS[g].label.toLowerCase()}: ${i.groups[g]}`).join(", ")}) · ${i.confidence} confidence` });
    out.push({ t: "kv", k: r.editedInterpretation ? "AI interpretation (original)" : "AI interpretation", v: i.interpretation });
    if (r.editedInterpretation) out.push({ t: "kv", k: "Founder's interpretation (edited)", v: r.editedInterpretation });
    if (r.note) out.push({ t: "kv", k: "Founder's note", v: r.note });
    if (has("quotes")) {
      out.push(...quoteBlocks(i.quoteIds));
      if (i.counterQuoteIds.length) {
        out.push({ t: "p", text: "Against this finding:" });
        out.push(...quoteBlocks(i.counterQuoteIds));
      }
    }
  };

  if (has("findings")) {
    const accepted = a.insights.filter((i) => reviewOf(s, i.id).status === "accepted");
    out.push({ t: "h2", text: `Accepted findings (${accepted.length})` });
    if (!accepted.length) out.push({ t: "p", text: "None yet." });
    accepted.forEach(finding);
    if (o.includeUnreviewed) {
      const pending = a.insights.filter((i) => reviewOf(s, i.id).status === "pending");
      if (pending.length) {
        out.push({ t: "h2", text: `Unreviewed AI findings (${pending.length})` });
        pending.forEach(finding);
      }
    }
    const rejected = a.insights.filter((i) => reviewOf(s, i.id).status === "rejected");
    if (rejected.length) {
      out.push({ t: "h2", text: `Rejected interpretations (${rejected.length})` });
      rejected.forEach((i) => {
        const r = reviewOf(s, i.id);
        out.push({ t: "li", text: `${i.title}${r.note ? `. Founder's note: ${r.note}` : ""}` });
      });
    }
  }

  if (has("contradictions") && a.contradictions.length) {
    out.push({ t: "h2", text: `Contradictions (${a.contradictions.length})` });
    a.contradictions.forEach((c) => {
      out.push({ t: "h3", text: c.question });
      out.push(...quoteBlocks(c.sideA), ...quoteBlocks(c.sideB));
      if (c.whyItMatters) out.push({ t: "kv", k: "AI interpretation", v: c.whyItMatters });
    });
  }

  // Web findings stay in their own section, never mixed with customer evidence.
  const webbed = a.insights.filter((i) => s.web[i.id]);
  if (has("web") && webbed.length) {
    out.push({ t: "h2", text: `From the web (${webbed.length})` });
    out.push({ t: "p", text: "Public web sources found by searches the founder ran. Not customer evidence. Sources are paraphrased, not quoted." });
    webbed.forEach((i) => {
      const w = s.web[i.id];
      out.push({ t: "h3", text: i.title });
      out.push({ t: "kv", k: "Compared with your conversations", v: VERDICTS[w.verdict].label });
      out.push({ t: "kv", k: "Searches run", v: w.queries.join("; ") });
      out.push({ t: "kv", k: "AI summary", v: w.summary });
      w.sources.forEach((x) => out.push({ t: "li", text: `${KIND[x.kind]}: ${x.paraphrase} (${x.url})` }));
    });
  }

  if (has("questions")) {
    out.push({ t: "h2", text: "Open questions" });
    a.insights.filter((i) => reviewOf(s, i.id).status === "needs_research").forEach((i) =>
      out.push({ t: "li", text: `${i.title} (marked by founder as needing more research)${i.followUp ? `. Ask next: ${i.followUp}` : ""}` }),
    );
    a.gaps.forEach((g) => out.push({ t: "li", text: `${g.question}${g.followUp ? `. Ask next: ${g.followUp}` : ""} (AI-identified gap)` }));
  }

  if (has("conclusions")) {
    const d = s.decisions;
    out.push({ t: "h2", text: "Founder's conclusions" });
    if (d.assumptions.length) {
      out.push({ t: "h3", text: "Assumptions" });
      const lv = { strong: "Stronger evidence", some: "Some evidence", none: "Unproven" };
      d.assumptions.forEach((x) => out.push({ t: "li", text: `${x.text}: ${lv[x.level]}` }));
    }
    out.push({ t: "kv", k: "What we learned", v: d.learned || "-" });
    out.push({ t: "kv", k: "What we investigate next", v: d.next || "-" });
    out.push({ t: "kv", k: "What we are deciding", v: d.deciding || "-" });
  }

  if (has("limitations")) {
    const v = a.verification;
    out.push({ t: "h2", text: "Limitations" });
    out.push({ t: "li", text: `Based on ${N} interviews. A sample this size cannot establish market demand.` });
    out.push({ t: "li", text: "Themes, evidence types and interpretations were produced by an AI model and can be wrong. Each finding's review status is shown above." });
    out.push({ t: "li", text: `Every quote was checked against its source transcript: ${v.passed} of ${v.checked} cited quotes confirmed${v.removed ? `, ${v.removed} removed` : ""}.` });
    out.push({ t: "li", text: "Counts are distinct participants, not mentions. Confidence is computed from how many people gave behavioural evidence." });
    out.push({ t: "li", text: "Participant names in speaker labels were replaced with IDs. Other names mentioned in conversation may not be." });
  }

  if (has("usage")) {
    const u = usage(s);
    out.push({ t: "h2", text: "AI usage for this run" });
    out.push({ t: "kv", k: "Model", v: u.models.join(", ") || "-" });
    out.push({ t: "kv", k: "Model requests", v: `${u.calls} (${u.ok} successful${u.limited ? `, ${u.limited} rate-limited and retried` : ""})` });
    out.push({ t: "kv", k: "Web searches", v: `${u.searches}` });
    out.push({ t: "kv", k: "Tokens", v: `${u.total.toLocaleString()} (${u.prompt.toLocaleString()} input, ${u.completion.toLocaleString()} output)` });
  }
  return out;
}

export function toMarkdown(s: State, o: ReportOpts) {
  return blocks(s, o)
    .map((b) => {
      switch (b.t) {
        case "h1": return `# ${b.text}\n`;
        case "h2": return `\n## ${b.text}\n`;
        case "h3": return `\n### ${b.text}\n`;
        case "p": return `${b.text}\n`;
        case "kv": return `**${b.k}:** ${b.v}\n`;
        case "quote": return `> "${b.text}"\n> (${b.src})\n`;
        case "li": return `- ${b.text}`;
      }
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function toHtml(s: State, o: ReportOpts) {
  const body = blocks(s, o)
    .map((b) => {
      switch (b.t) {
        case "h1": case "h2": case "h3": return `<${b.t}>${esc(b.text)}</${b.t}>`;
        case "p": return `<p>${esc(b.text)}</p>`;
        case "kv": return `<p><strong>${esc(b.k)}:</strong> ${esc(b.v)}</p>`;
        case "quote": return `<blockquote>&ldquo;${esc(b.text)}&rdquo;<br><small>${esc(b.src)}</small></blockquote>`;
        case "li": return `<ul><li>${esc(b.text)}</li></ul>`;
      }
    })
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(s.project.name || "Report")}</title>
<style>body{font-family:Arial,sans-serif;max-width:760px;margin:32px auto;padding:0 20px;line-height:1.5;color:#111}
h1{font-size:26px}h2{font-size:20px;margin-top:28px;border-bottom:2px solid #111;padding-bottom:4px}h3{font-size:16px;margin-top:20px}
blockquote{margin:8px 0;padding:8px 12px;border-left:4px solid #3D5AFE;background:#F1EDE3}ul{margin:4px 0}</style></head><body>${body}</body></html>`;
}
