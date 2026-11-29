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
- **Revival Score:** a 0 to 100 score from six visible parts: recent human commits, issue responsiveness, active forks, license, backlog, and not being archived. Each part shows its points.
- **Honest data:** bot commits are ignored for dates and counts, the sample size is shown, and sample limits are called out. Renamed repositories show their canonical name, and forks link to their parent.
- **AI autopsy with checks:** Claude writes the cause of death, the resurrection steps and the evidence. Code then checks the output: a made-up time of death becomes "unknown", and suggested alternatives are kept only if GitHub search finds them.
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

Open http://localhost:3000, paste a GitHub repository URL, and press Summon. Without `ANTHROPIC_API_KEY` the report page shows an error screen, because the AI step cannot run; the example graves also need a live AI call unless a saved report exists.

## Environment variables

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Yes, for AI autopsies | none | Claude API key. Never commit it. |
| `ANTHROPIC_MODEL` | No | `claude-haiku-5-5` | Model used for autopsies. |
| `GITHUB_TOKEN` | Strongly recommended | none | GitHub token for GitHub API calls. Without it GitHub allows about 60 requests an hour. A public read-only token is enough. |
| `DAILY_AI_LIMIT` | No | `200` | Maximum AI calls per UTC day on each server instance. `0` turns AI off. |

Secrets come only from environment variables. Put local values in `.env.local`, which git ignores. `.env.example` lists the names with empty values.

## Deploy on Vercel

1. Push the repository to GitHub.
2. In Vercel, choose **Add New → Project**, import the repository, and keep the default Next.js settings.
3. Under **Environment Variables**, add `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, and optionally `ANTHROPIC_MODEL` and `DAILY_AI_LIMIT`. Set them for Production and Preview.
4. Deploy. Check the service is up at `/api/ping`, which returns `{ "ok": true }`. `/api/health` also reports whether `GITHUB_TOKEN` is set.

Note: each serverless instance keeps its own cache, rate limit and daily AI count. The daily limit is therefore a per-instance ceiling, not a global one.

## Run the tests

```bash
npm test            # all unit, component and property tests (Vitest and fast-check)
npm run typecheck   # TypeScript, strict mode
npm run build       # production build
```

The tests never reach the network. GitHub, GitHub search and Anthropic are all replaced with fakes.

To check real repositories against the live GitHub API, run the benchmark. It needs `GITHUB_TOKEN` in `.env.local` or the shell:

```bash
npm run benchmark -- zenazn/goji atom/atom
```

## Built with Kiro

This project was built with [Kiro](https://kiro.dev), in spec-driven steps:

- **[`.kiro/specs`](.kiro/specs):** one folder per feature, each with requirements, a design and a task list. These cover the core engine, the AI autopsy, the UI, status and hardening, the pull-requests-disabled bug fix, and README signal precision.
- **[`.kiro/steering`](.kiro/steering):** project rules that Kiro follows: the product scope and honesty rule, the technical stack and architecture, and the coroner voice used for all user-facing text.
- **[`.kiro/hooks`](.kiro/hooks):** three automatic checks that run on save: related tests, the voice check, and a secret scan.

## License

MIT. See [LICENSE](LICENSE).
