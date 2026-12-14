import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Mark } from "@/components/ui";

const REPO = process.env.NEXT_PUBLIC_REPO_URL || "https://github.com/abigailajohn/signalcheck";

const bubble = (side: "left" | "right", rotate: number, extra: CSSProperties = {}): CSSProperties => ({
  alignSelf: side === "left" ? "flex-start" : "flex-end",
  maxWidth: "82%",
  background: "#fff",
  border: "3px solid var(--ink)",
  borderRadius: side === "left" ? "18px 18px 18px 4px" : "18px 18px 4px 18px",
  padding: "12px 14px",
  boxShadow: "4px 4px 0 var(--ink)",
  transform: `rotate(${rotate}deg)`,
  ...extra,
});

const Hi = ({ children }: { children: ReactNode }) => <span style={{ background: "var(--yellow)", padding: "0 3px" }}>{children}</span>;
const chip: CSSProperties = { height: 36, display: "inline-flex", alignItems: "center", padding: "0 14px", borderRadius: 10, border: "2px solid var(--ink)", background: "#fff", fontWeight: 700, fontSize: 14 };
const doc: CSSProperties = { width: 56, height: 72, background: "#fff", border: "3px solid var(--ink)", borderRadius: 8 };
const miniBar = (w: string) => (
  <span style={{ display: "flex", height: 20, border: "2px solid var(--ink)", borderRadius: 999, overflow: "hidden", background: "#fff" }}>
    <span style={{ width: w, background: "var(--blue)", borderRight: "2px solid var(--ink)" }} />
  </span>
);

export default function Landing() {
  return (
    <div style={{ minHeight: "100vh", fontSize: 16 }}>
      <header style={{ maxWidth: 1240, margin: "0 auto", padding: "24px 32px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Mark />
          <span className="brand-name">SignalCheck</span>
        </div>
        <nav aria-label="Main" style={{ display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap", fontWeight: 500 }}>
          <a href="#how" style={{ textDecoration: "none" }}>How it works</a>
          {REPO && <a href={REPO} style={{ textDecoration: "none" }}>GitHub</a>}
          <Link href="/project/new?fresh=1" className="btn ink" style={{ boxShadow: "none" }}>Try it free</Link>
        </nav>
      </header>

      <section style={{ maxWidth: 1240, margin: "0 auto", padding: "48px 32px 72px", display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" }}>
        <div style={{ flex: "1 1 480px", minWidth: 0 }}>
          <h1 style={{ fontSize: "clamp(44px, 6vw, 72px)", lineHeight: 0.98, letterSpacing: "-0.03em" }}>Hear what your customers are really saying.</h1>
          <p style={{ margin: "22px 0 0", fontSize: 20, lineHeight: 1.5, maxWidth: 520 }}>Upload your interviews. See the patterns, the contradictions and what&apos;s real.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 30 }}>
            <Link href="/project/new?sample=1" className="btn lg blue">Try it with sample interviews</Link>
            <Link href="/project/new?fresh=1" className="btn lg">Upload your own</Link>
          </div>
        </div>

        <div aria-hidden="true" style={{ flex: "1 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={bubble("left", -1.5)}><div className="small" style={{ fontWeight: 700 }}>Conversation 1</div><div style={{ marginTop: 4, lineHeight: 1.4 }}>&ldquo;We track everything in <Hi>spreadsheets</Hi>.&rdquo;</div></div>
            <div style={bubble("right", 1.5)}><div className="small" style={{ fontWeight: 700 }}>Conversation 2</div><div style={{ marginTop: 4, lineHeight: 1.4 }}>&ldquo;It <Hi>eats hours</Hi> every week.&rdquo;</div></div>
            <div style={bubble("left", -1, { marginLeft: 24 })}><div className="small" style={{ fontWeight: 700 }}>Conversation 3</div><div style={{ marginTop: 4, lineHeight: 1.4 }}>&ldquo;We <Hi>do it all by hand</Hi> for now.&rdquo;</div></div>
          </div>
          <div style={{ display: "flex", justifyContent: "center", padding: "4px 0" }}>
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v15M6 13l6 6 6-6" /></svg>
          </div>
          <div style={{ background: "#fff", border: "3px solid var(--ink)", borderRadius: 22, padding: "18px 20px", boxShadow: "6px 6px 0 var(--ink)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 20 }}>Manual work is slowing them down</span>
              <span style={{ fontWeight: 800 }}>34 of 50 people</span>
            </div>
            <div style={{ display: "flex", height: 28, marginTop: 12, border: "2px solid var(--ink)", borderRadius: 999, overflow: "hidden" }}>
              <span style={{ width: "56%", background: "var(--blue)", borderRight: "2px solid var(--ink)" }} />
              <span style={{ width: "12%", background: "var(--lightblue)", borderRight: "2px solid var(--ink)" }} />
              <span style={{ width: "32%", background: "var(--sand)" }} />
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <span style={{ ...chip, background: "var(--blue)", color: "#fff" }}>Accept</span>
              <span style={chip}>Edit</span>
              <span style={chip}>Reject</span>
            </div>
          </div>
        </div>
      </section>

      <section id="how" style={{ background: "var(--ink)", color: "#fff", padding: "72px 32px" }}>
        <div style={{ maxWidth: 1240, margin: "0 auto" }}>
          <h2 style={{ fontSize: 48, letterSpacing: "-0.02em" }}>How it works</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 20, marginTop: 32 }}>
            {[
              {
                n: "1", t: "Upload", d: "Your conversation notes and transcripts.",
                art: (
                  <div style={{ height: 96, display: "flex", alignItems: "flex-end", gap: 8 }}>
                    <span style={{ ...doc, transform: "rotate(-8deg)" }} /><span style={doc} /><span style={{ ...doc, transform: "rotate(8deg)" }} />
                  </div>
                ),
              },
              {
                n: "2", t: "Analyse", d: "Every conversation, compared.",
                art: (
                  <div style={{ height: 96, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 8 }}>
                    {miniBar("60%")}{miniBar("40%")}{miniBar("20%")}
                  </div>
                ),
              },
              {
                n: "3", t: "You decide", d: "You approve what it means.",
                art: (
                  <div style={{ height: 96, display: "flex", alignItems: "flex-end", gap: 10 }}>
                    <span style={{ width: 64, height: 64, borderRadius: 16, border: "3px solid var(--ink)", background: "var(--blue)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
                    </span>
                    <span style={{ width: 64, height: 64, borderRadius: 16, border: "3px solid var(--ink)", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </span>
                  </div>
                ),
              },
            ].map((c) => (
              <div key={c.n} style={{ background: "#fff", color: "var(--ink)", border: "3px solid #fff", borderRadius: 22, padding: 24 }}>
                <div aria-hidden="true" style={{ marginBottom: 18 }}>{c.art}</div>
                <div style={{ fontFamily: "var(--display)", fontSize: 44, fontWeight: 800 }}>{c.n}</div>
                <h3 style={{ margin: "8px 0 0", fontSize: 24 }}>{c.t}</h3>
                <p style={{ margin: "10px 0 0", lineHeight: 1.5 }}>{c.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer style={{ borderTop: "3px solid var(--ink)", padding: "24px 32px", fontSize: 14, fontWeight: 500 }}>
        <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
          <span>SignalCheck</span>
          {REPO && <a href={REPO}>Source on GitHub</a>}
        </div>
      </footer>
    </div>
  );
}
