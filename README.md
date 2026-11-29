# Séance

Séance turns any public GitHub repository into an autopsy report, so you can tell in a minute whether an abandoned project is worth depending on, forking, or reviving.

## The problem

Developers often find a useful library that has gone quiet. Before depending on it, they have to read the commit log, the issue tracker and the README to guess whether the project is dead, finished or just slow. That takes time, and the answer is easy to get wrong. A quiet repository is not always dead: a finished utility is complete, and a bot can make a dead repository look busy.

Séance gathers the public facts, applies fixed rules to them, and writes a report that cites its evidence.

## Screenshot

![Séance death certificate for an archived project](docs/screenshot-placeholder.png)

*Placeholder: replace with a screenshot of a real report.*

## Features

- **Status:** every repository is classified as **alive**, **complete** (quiet but finished) or **dead**, with the reasons listed.
- **Revival Score:** a 0 to 100 score from seven visible parts: recent human commits, issue responsiveness, active forks, license, backlog, not being archived, and CI status. Each part shows its points.
- **Honest data:** bot commits are ignored for dates and counts, the sample size is shown, and sample limits are called out. Renamed repositories show their canonical name, and forks link to their parent.
- **AI autopsy with checks:** an AI model (Google Gemini by default, or Claude) writes the cause of death, the resurrection steps and the evidence. Code then checks the output: a made-up time of death becomes "unknown", and suggested alternatives are kept only if GitHub search finds them.
- **Downloads and sharing:** a `RESURRECT.md` checklist and a share link that regenerates the report.
- **Example graves:** three example repositories, one per status, work even when the live service is down, using saved reports.
- **Accessible:** keyboard navigation, visible focus, reduced-motion support, and text alternatives for every chart and gauge.

## Run locally

Requirements: Node.js 20.9 or newer, and npm.

```bash
npm install
cp .env.example .env.local   # then fill in the values (see below)
npm run dev
```

Open http://localhost:3000, paste a GitHub repository URL, and press Summon. Without an AI key the report page shows an error screen, because the AI step cannot run. The example graves also need a live AI call unless a saved report exists.

The default AI provider is Google Gemini, which has a free tier:

1. Create a key at https://aistudio.google.com/apikey.
2. In `.env.local`, set `GOOGLE_API_KEY` to that key. `AI_PROVIDER=google` and `GOOGLE_MODEL=gemini-3.1-flash-lite` are the defaults.
3. Restart `npm run dev`.

On the free tier, Google may use prompts and responses to improve its products. Check Google's current terms before sending private code or data.

To use Anthropic instead, set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`. Anthropic's API needs paid credit.

## Environment variables

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `AI_PROVIDER` | No | `google` | AI service for autopsies: `google` or `anthropic`. |
| `GOOGLE_API_KEY` | Yes, when `AI_PROVIDER=google` | none | Google AI Studio key. Never commit it. |
| `GOOGLE_MODEL` | No | `gemini-3.1-flash-lite` | Gemini model used for autopsies. It is free of charge on the free tier. |
| `ANTHROPIC_API_KEY` | Yes, when `AI_PROVIDER=anthropic` | none | Anthropic API key. Never commit it. |
| `ANTHROPIC_MODEL` | No | `claude-haiku-5-5` | Claude model used when `AI_PROVIDER=anthropic`. |
| `GITHUB_TOKEN` | Strongly recommended | none | GitHub token for GitHub API calls. Without it GitHub allows about 60 requests an hour. A public read-only token is enough. |
| `DAILY_AI_LIMIT` | No | `200` | Maximum AI calls per UTC day on each server instance. `0` turns AI off. |

Secrets come only from environment variables. Put local values in `.env.local`, which git ignores. `.env.example` lists the names with empty values.

## Deploy on Vercel

1. Push the repository to GitHub.
2. In Vercel, choose **Add New → Project**, import the repository, and keep the default Next.js settings.
3. Under **Environment Variables**, add `GOOGLE_API_KEY` (or `AI_PROVIDER=anthropic` with `ANTHROPIC_API_KEY`), `GITHUB_TOKEN`, and optionally `GOOGLE_MODEL`, `AI_PROVIDER`, and `DAILY_AI_LIMIT`. Set them for Production and Preview.
4. Deploy. Check the service is up at `/api/ping`, which returns `{ "ok": true }`. `/api/health` also reports whether `GITHUB_TOKEN` is set.

Note: each serverless instance keeps its own cache, rate limit and daily AI count. The daily limit is therefore a per-instance ceiling, not a global one.

## Run the tests

```bash
npm test            # all unit, component and property tests (Vitest and fast-check)
npm run typecheck   # TypeScript, strict mode
npm run build       # production build
```

The tests never reach the network. GitHub, GitHub search and the AI providers are all replaced with fakes.

To check real repositories against the live GitHub API, run the benchmark. It needs `GITHUB_TOKEN` in `.env.local` or the shell:

```bash
npm run benchmark -- zenazn/goji atom/atom
```

## Resurrection case study: tj/co

To test the idea on a real dead project, Séance diagnosed [tj/co](https://github.com/tj/co), the generator-based async library with 11,823 stars and no human commit since 2016-10-17.

- **Diagnosis:** dead, evidence medium, Revival Score 46/100. The coroner's cause of death is that `async`/`await` made the library unnecessary. See [`case-studies/co/DIAGNOSIS.md`](case-studies/co/DIAGNOSIS.md) and the saved report.
- **Revival:** [`case-studies/co-revived`](case-studies/co-revived) is a typed, dependency-free port. It keeps the original behavior (all 11 original test files, ported, pass) and fixes defects found by reading the source. 13 new tests cover the fixes, and 10 of them fail on the 2016 code.
- **Honest limits:** it is a case study, not a published package, and for new code the guide in its README says to use `async`/`await`. Séance suggested no alternatives for `co`, so none are listed.

## Built with Kiro

This project was built with [Kiro](https://kiro.dev), in spec-driven steps:

- **[`.kiro/specs`](.kiro/specs):** one folder per feature, each with requirements, a design and a task list. These cover the core engine, the AI autopsy, the UI, status and hardening, the pull-requests-disabled bug fix, and README signal precision.
- **[`.kiro/steering`](.kiro/steering):** project rules that Kiro follows: the product scope and honesty rule, the technical stack and architecture, and the coroner voice used for all user-facing text.
- **[`.kiro/hooks`](.kiro/hooks):** three automatic checks that run on save: related tests, the voice check, and a secret scan.

## License

MIT. See [LICENSE](LICENSE).
