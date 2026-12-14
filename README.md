# SignalCheck

**Customer discovery intelligence for early-stage founders.**

Upload your customer conversation transcripts. SignalCheck compares them all, links every finding to the exact words customers used, separates what people already do from what they only say they would do, and leaves every decision to you.

- **Live app:** https://signalcheck-agent.vercel.app
- **Demo video:** [TODO: YouTube or Vimeo link]
- **Submission docs:** [AI Disclosure, Time-Saved Report, Human Judgment, Responsible AI](docs/SUBMISSION.md)

Built for the AI Agents for Founders Challenge 2026. Runs on free tiers only.

## The task it speeds up

After a round of customer discovery, a founder has a pile of transcripts. Turning them into evidence means rereading each one, pulling out what people said, comparing across conversations, spotting contradictions, and telling real behaviour apart from polite interest. That takes hours, and memory favours the most recent or most enthusiastic conversation.

SignalCheck does the reading and comparing. The founder does the judging.

## How it works

**Set up → Analyse → Review → Decide → Export**

1. **Set up.** Name the project, the problem, what you're building, who it's for and what you want to learn. Add TXT or DOCX transcripts (tested with 50+), or use the synthetic sample.
2. **Analyse.** One agent works through fixed stages, each its own short request: read each conversation, compare them, verify every quote, build the dashboard. Progress on screen is real.
3. **Review (human checkpoint).** For each finding: see who said what, read the quotes in context, then accept, edit, reject or mark it as needing more research. Optionally check it against public web sources.
4. **Decide.** Record your assumptions, what you learned, what to investigate next, and what you're deciding, in your own words.
5. **Export.** PDF, Word or Markdown. Customer quotes, AI interpretation and founder conclusions stay in separate, labelled sections.

## Architecture

See the [architecture diagram](docs/ARCHITECTURE.md).

**Key design choices**

- **One agent, fixed stages.** Each stage is a separate short API request driven by the browser, so no request runs long and a stopped run resumes where it left off.
- **Built for free-tier limits.** Each conversation is read in its own request. Comparison works on short structured notes, not full transcripts. With many conversations, notes are compared in groups of up to 12 people and the groups' themes are merged. Requests are paced from the provider's rate-limit headers. When a per-minute limit is hit, the screen shows a countdown and retries. When the main model reaches its daily limit, requests move to a second free model; only if every model is out does the run stop, with a clear message, keeping finished work.
- **Quotes can't be invented.** The model extracts quotes, the server checks each one exists verbatim in the transcript, and the browser checks again at the exact position before anything is shown. In comparison and merge steps, the model can only cite quote IDs it was given; it never writes quote text.
- **Numbers come from code, not the model.** Counts are distinct people, not mentions. Confidence follows a fixed rule (see [docs/SUBMISSION.md](docs/SUBMISSION.md#confidence-rule)).
- **Untrusted input stays data.** Transcript text and web results are wrapped in a random per-request boundary and declared as data. Output is checked for banned claims ("validated", "you should build"…); a failure is sent back once with the reason, then the offending sentence is removed.

## Run locally

Requires Node 20+.

```bash
npm install
cp .env.example .env.local   # then add your free Groq key
npm run dev
```

Open http://localhost:3000 and choose **Try it with sample interviews**.

### Environment variables

| Variable | Required | Notes |
|---|---|---|
| `GROQ_API_KEY` | yes | Free key from [console.groq.com](https://console.groq.com/keys). Server-side only. |
| `LLM_MODEL` | no | Default `openai/gpt-oss-120b`. |
| `LLM_FALLBACK_MODELS` | no | Used when a model reaches its daily limit. Default `openai/gpt-oss-20b`. Set it empty to turn it off. |
| `LLM_BASE_URL` | no | Any OpenAI-compatible free-tier endpoint. Default Groq. |
| `TAVILY_API_KEY` | no | Free key from [tavily.com](https://app.tavily.com) for "From the web". Without it, web research is turned off. |
| `WEB_SEARCHES_PER_PROJECT` | no | Default 15. |
| `WEB_SEARCHES_PER_DAY` | no | Server-wide daily cap. Default 150. |
| `NEXT_PUBLIC_REPO_URL` | no | GitHub link on the landing page. Defaults to this repository. |

Keys are read only on the server and never reach the browser, logs or exports.

### Deploy

Import the repository in Vercel (Hobby plan), add the environment variables above, and deploy. No database is needed.

## Test data

All transcripts in this repository are synthetic. No real people.

- `public/samples/`: the 6 conversations behind "Try it with sample interviews".
- `test/fixtures/conversations-50/`: 50 conversations for testing at scale, including long ones that get split and one containing a prompt-injection attempt. Regenerate with:

```bash
node scripts/make-test-conversations.mjs
```

On the Groq free tier a 50-conversation run takes about 20 minutes and close to the free daily limit of 200,000 tokens. A sample run uses about 36,000.

## Project structure

```
src/app/                 screens and API routes
src/app/api/             extract, synthesize, merge, web/queries, web/research
src/lib/pipeline.ts      stage driver, pacing, grouping, resume
src/lib/verify.ts        verbatim quote matching
src/lib/anonymise.ts     names → participant IDs
src/lib/analysis.ts      counts, evidence groups, confidence
src/lib/prompts.ts       prompts with untrusted-data boundaries
src/lib/guardrails.ts    banned claims
src/lib/report.ts        export (PDF, Word, Markdown)
```

## Built with

Next.js, React, zod, mammoth (DOCX text). Fonts: Bricolage Grotesque and DM Sans (Google Fonts). Built with help from AI coding tools; see the [AI Disclosure](docs/SUBMISSION.md#ai-disclosure-statement).
