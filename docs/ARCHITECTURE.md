# SignalCheck architecture

![SignalCheck architecture](architecture.png)

Source: [architecture.html](architecture.html). Text version below.

```mermaid
flowchart TB
  subgraph Browser["Browser (founder's device)"]
    U[Upload TXT / DOCX] --> X[Extract text]
    X --> A["Anonymise<br/>names → P1, P2…<br/>emails, phones removed"]
    A --> P["Pipeline driver<br/>one request per step, paced to free-tier limits"]
    P --> V["Stage 4: re-verify every quote<br/>at its exact position"]
    V --> C["Counts, evidence groups, confidence<br/>computed in code"]
    C --> D[Dashboard]
    D --> R{"Founder review<br/>accept · edit · reject · needs research"}
    R --> DEC[Founder decisions]
    DEC --> E[Export report]
    S[("localStorage: results, reviews, decisions<br/>sessionStorage: transcript text, this tab only")]
  end

  subgraph Server["Next.js API routes (Vercel)"]
    EX["/api/extract<br/>Stage 2: one conversation → notes + quotes<br/>quotes verified verbatim"]
    SY["/api/synthesize<br/>Stage 3: compare notes, ≤12 people per group<br/>cites quote IDs only"]
    MG["/api/merge<br/>Stage 3b: combine groups<br/>evidence merged in code"]
    WQ["/api/web/queries<br/>propose 2–3 searches"]
    WR["/api/web/research<br/>search, summarise, verdict"]
  end

  P -->|anonymised text| EX
  P -->|short notes| SY
  P -->|group themes| MG
  R -.->|only when asked| WQ
  R -.->|founder-edited searches| WR
  EX & SY & MG & WQ & WR --> LLM["Groq free tier<br/>openai/gpt-oss-120b<br/>fallback: openai/gpt-oss-20b at the daily limit"]
  WR --> T["Tavily free tier<br/>web search"]
```

Every model response passes the same guards: zod schema validation, a banned-claim check, one repair retry with the reason, and an untrusted-data boundary around transcript and web text.
