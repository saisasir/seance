import "server-only";
import type { z } from "zod";
import {
  COMPARE_COMMITS_PER_PAGE,
  OPEN_PULL_SAMPLE,
  pickCandidatePulls,
  PULL_FILES_LIMIT,
  type CommunityRaw,
  type ForkCompareResult,
} from "@/lib/communityFixes";
import type { AltRaw } from "@/lib/alternativesCompare";
import { parseRetryAfterMs, retryWaitMs } from "@/lib/backoff";
import type { RepoRef } from "@/lib/repoUrl";
import {
  gitHubClosedPullsSchema,
  gitHubCommitsSchema,
  gitHubCompareSchema,
  gitHubForksSchema,
  gitHubIssuesSchema,
  gitHubOpenPullsSchema,
  gitHubPullFilesSchema,
  gitHubPullsSchema,
  gitHubReadmeSchema,
  gitHubReleaseListSchema,
  gitHubReleaseSchema,
  gitHubRepoSchema,
  gitHubSearchSchema,
  gitHubAlternativeRepoSchema,
  gitHubAlternativeReleaseSchema,
  gitHubWorkflowRunsSchema,
  type GitHubReleaseListItem,
  type GitHubSearchItem,
  type OptionalSignal,
} from "@/lib/schemas";
import {
  CI_RUN_LIMIT,
  CLOSED_PULL_LIMIT,
  COMMIT_LIMIT,
  PULL_LIMIT,
  selectForks,
  selectIssues,
  truncateReadme,
  type RepoSnapshot,
} from "@/lib/vitals";

export type GitHubErrorCode = "REPO_NOT_FOUND" | "GITHUB_RATE_LIMITED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";

export class GitHubError extends Error {
  readonly code: GitHubErrorCode;
  /** HTTP status from GitHub, or null for network failures. */
  readonly status: number | null;

  constructor(code: GitHubErrorCode, status: number | null, options?: { cause?: unknown }) {
    super(`GitHub request failed: ${code}${status === null ? "" : ` (HTTP ${status})`}`, options);
    this.name = "GitHubError";
    this.code = code;
    this.status = status;
  }
}

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

export type GitHubClientOptions = {
  fetch: FetchFn;
  token?: string | undefined;
  timeoutMs?: number;
  baseUrl?: string;
  /** Gets one safe line when an optional request fails. Never the token or a response body. */
  log?: (message: string) => void;
  /** First wait before retrying a transient 5xx answer. It doubles for each further retry, with jitter. Tests set 0. */
  retryDelayMs?: number;
};

/** An optional request's answer, or null when GitHub did not answer usably. */
type Optional<T> = { value: T } | null;

export type GitHubClient = {
  fetchSnapshot(ref: RepoRef): Promise<RepoSnapshot>;
  /**
   * Community fixes: recently updated open pull requests, files for the top candidates, and a compare against
   * each fork. At most 11 calls. Never rejects for GitHub problems: failed parts come back as null or "unavailable".
   */
  fetchCommunity(ref: RepoRef, options: { defaultBranch: string; forks: readonly string[] }): Promise<CommunityRaw>;
  /**
   * The release list for the project timeline (.kiro/specs/timeline-history): one call for the latest 100 releases.
   * Fail-soft: null (and one safe log line) when GitHub does not answer. An empty list is a real answer.
   */
  fetchReleases(ref: RepoRef): Promise<GitHubReleaseListItem[] | null>;
  /**
   * Alternatives comparison (.kiro/specs/alternatives-comparison): the repository, then its latest release. At most
   * 2 calls. Never rejects for GitHub problems: a failed repository gives `repo: null` (and no release call), a failed
   * release gives `{ kind: "unavailable" }`, a 404 release gives `{ kind: "none" }`.
   */
  fetchAlternative(ref: RepoRef): Promise<Pick<AltRaw, "repo" | "release">>;
  /** Repository search. Returns no items (not an error) when GitHub says the query names no repository. */
  searchRepositories(query: string, options?: { sortByStars?: boolean }): Promise<GitHubSearchItem[]>;
  /**
   * Dependency check-up (.kiro/specs/dependency-checkup): the text of ONE of four root files of the default branch, as
   * raw text, at most 200 KB. Any other name is refused without a request. Fail-soft: never rejects for GitHub problems.
   */
  fetchRootFile(ref: RepoRef, name: RootFileName): Promise<RootFileResult>;
};

/** The only files the check-up ever reads from a repository. */
export const ROOT_FILE_NAMES = ["package.json", "package-lock.json", "requirements.txt", "pyproject.toml"] as const;
export type RootFileName = (typeof ROOT_FILE_NAMES)[number];
export const MAX_ROOT_FILE_BYTES = 200 * 1024;
export type RootFileResult = { status: "ok"; text: string } | { status: "not-found" } | { status: "too-large" } | { status: "unavailable" };

const JSON_ACCEPT = "application/vnd.github+json";
const RAW_ACCEPT = "application/vnd.github.raw+json";
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 3;
/** Statuses that are GitHub's own short outages. A request that gets one is tried again, up to MAX_RETRIES times. */
const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);
/** Retries after the first try, so a request is sent at most 3 times. The 10 second limit covers all of them. */
const MAX_RETRIES = 2;
/** No single wait is longer than this, Retry-After included. */
const MAX_RETRY_WAIT_MS = 2_000;

export function createGitHubClient(options: GitHubClientOptions): GitHubClient {
  const { fetch: fetchFn, token, timeoutMs = 10_000, baseUrl = "https://api.github.com", log = console.warn, retryDelayMs = 300 } = options;
  const apiOrigin = new URL(baseUrl).origin;

  /**
   * GET with redirects followed by hand: renamed and transferred repositories answer 301.
   * Only redirects to the API host are followed, so the token is never sent anywhere else.
   */
  async function get(path: string, accept: string): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: accept,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "seance",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const signal = AbortSignal.timeout(timeoutMs);

    let url = `${baseUrl}${path}`;
    let retries = 0;
    for (let hop = 0; ; hop++) {
      let res: Response;
      try {
        res = await fetchFn(url, { headers, signal, cache: "no-store", redirect: "manual" });
      } catch (cause) {
        // fetch only throws for network failures and timeouts.
        throw new GitHubError("NETWORK_ERROR", null, { cause });
      }
      if (TRANSIENT_STATUSES.has(res.status) && retries < MAX_RETRIES) {
        // Retries with a growing wait for a short GitHub outage, so one bad answer does not end a report.
        // The same 10 second limit covers every try, so a lasting outage still ends quickly.
        retries += 1;
        const wait = retryWaitMs(
          retries,
          { baseMs: retryDelayMs, capMs: MAX_RETRY_WAIT_MS },
          Math.random,
          parseRetryAfterMs(res.headers.get("retry-after"), Date.now()),
        );
        await res.body?.cancel();
        await new Promise((resolve) => setTimeout(resolve, wait));
        hop -= 1;
        continue;
      }
      if (!REDIRECT_STATUSES.has(res.status)) return res;

      await res.body?.cancel();
      const location = res.headers.get("location");
      const next = location ? new URL(location, url) : null;
      if (!next || next.origin !== apiOrigin || hop >= MAX_REDIRECTS) {
        throw new GitHubError("UPSTREAM_ERROR", res.status);
      }
      url = next.toString();
    }
  }

  function fail(res: Response): never {
    if (res.status === 403 || res.status === 429) throw new GitHubError("GITHUB_RATE_LIMITED", res.status);
    throw new GitHubError("UPSTREAM_ERROR", res.status);
  }

  async function parseJson<S extends z.ZodType>(res: Response, schema: S): Promise<z.infer<S>> {
    let body: unknown;
    try {
      body = await res.json();
    } catch (cause) {
      throw new GitHubError("UPSTREAM_ERROR", res.status, { cause });
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new GitHubError("UPSTREAM_ERROR", res.status, { cause: parsed.error });
    return parsed.data;
  }

  /**
   * Fail-soft: any GitHub error (4xx, 5xx, network, timeout, bad redirect, malformed body) gives null and one
   * safe log line, and never fails the report. Other errors are bugs and are thrown.
   */
  async function optional<T>(signal: OptionalSignal | "releases", path: string, read: (res: Response) => Promise<T>): Promise<Optional<T>> {
    try {
      return { value: await read(await get(path, JSON_ACCEPT)) };
    } catch (e) {
      if (!(e instanceof GitHubError)) throw e;
      log(`github: ${signal} unavailable code=${e.code} status=${e.status ?? "none"}`);
      return null;
    }
  }

  return {
    async fetchSnapshot({ owner, repo }) {
      const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

      const repoP = get(base, JSON_ACCEPT).then((res) => {
        if (res.status === 404) throw new GitHubError("REPO_NOT_FOUND", 404);
        if (!res.ok) fail(res);
        return parseJson(res, gitHubRepoSchema);
      });

      const commitsP = get(`${base}/commits?per_page=${COMMIT_LIMIT}`, JSON_ACCEPT).then((res) => {
        if (res.status === 409) return []; // Empty repository.
        if (!res.ok) fail(res);
        return parseJson(res, gitHubCommitsSchema);
      });

      const issuesP = get(`${base}/issues?state=all&sort=created&direction=desc&per_page=100`, JSON_ACCEPT).then(
        async (res) => {
          if (res.status === 410) return []; // Issues are disabled.
          if (!res.ok) fail(res);
          return selectIssues(await parseJson(res, gitHubIssuesSchema));
        },
      );

      // Oldest first, so the first page holds the longest-waiting pull requests.
      const pullsP = get(`${base}/pulls?state=open&sort=created&direction=asc&per_page=${PULL_LIMIT}`, JSON_ACCEPT).then(
        async (res) => {
          if (res.status === 404) return []; // Pull requests are disabled.
          if (!res.ok) fail(res);
          return parseJson(res, gitHubPullsSchema);
        },
      );

      const forksP = get(`${base}/forks?sort=newest&per_page=100`, JSON_ACCEPT).then(async (res) => {
        if (!res.ok) fail(res);
        return selectForks(await parseJson(res, gitHubForksSchema));
      });

      const readmeP = get(`${base}/readme`, RAW_ACCEPT).then(async (res) => {
        if (res.status === 404) return null; // No README.
        if (!res.ok) fail(res);
        const parsed = gitHubReadmeSchema.safeParse(await res.text());
        if (!parsed.success) throw new GitHubError("UPSTREAM_ERROR", res.status, { cause: parsed.error });
        return truncateReadme(parsed.data);
      });

      // ---- Optional requests (signal-depth). They never reject for GitHub problems. ----

      // 404 means the repository has no published full release. That is a fact, not a missing signal.
      const releaseP = optional("release", `${base}/releases/latest`, async (res) => {
        if (res.status === 404) return null;
        if (!res.ok) fail(res);
        return parseJson(res, gitHubReleaseSchema);
      });

      const closedParams = new URLSearchParams({ state: "closed", sort: "updated", direction: "desc", per_page: String(CLOSED_PULL_LIMIT) });
      const closedPullsP = optional("mergedPulls", `${base}/pulls?${closedParams.toString()}`, async (res) => {
        if (res.status === 404) return []; // Pull requests are disabled.
        if (!res.ok) fail(res);
        return (await parseJson(res, gitHubClosedPullsSchema)).slice(0, CLOSED_PULL_LIMIT);
      });

      // Needs the default branch, so it starts as soon as the repository answers, while the others are in flight.
      // When the repository request fails the whole snapshot fails, so CI is not asked at all.
      const ciP = repoP.then(
        (repo) => {
          const params = new URLSearchParams({ branch: repo.default_branch, status: "completed", per_page: String(CI_RUN_LIMIT) });
          return optional("ci", `${base}/actions/runs?${params.toString()}`, async (res) => {
            if (res.status === 404) return []; // GitHub Actions is turned off.
            if (!res.ok) fail(res);
            const runs = (await parseJson(res, gitHubWorkflowRunsSchema)).workflow_runs;
            // Defensive: keep the filter even though the query asked for it.
            return runs
              .filter((run) => run.head_branch === repo.default_branch && (run.status ?? "completed") === "completed")
              .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
              .slice(0, CI_RUN_LIMIT);
          });
        },
        (): Optional<never> => null,
      );

      // allSettled + fixed order: the reported error never depends on which request finished first.
      const [r, c, i, p, f, m] = await Promise.allSettled([repoP, commitsP, issuesP, pullsP, forksP, readmeP]);
      if (r.status === "rejected") throw r.reason;
      if (c.status === "rejected") throw c.reason;
      if (i.status === "rejected") throw i.reason;
      if (p.status === "rejected") throw p.reason;
      if (f.status === "rejected") throw f.reason;
      if (m.status === "rejected") throw m.reason;

      const [release, closedPulls, ciRuns] = await Promise.all([releaseP, closedPullsP, ciP]);
      const unavailable: OptionalSignal[] = [];
      if (release === null) unavailable.push("release");
      if (closedPulls === null) unavailable.push("mergedPulls");
      if (ciRuns === null) unavailable.push("ci");

      return {
        repo: r.value,
        commits: c.value,
        issues: i.value,
        pulls: p.value,
        forks: f.value,
        readme: m.value,
        release: release?.value ?? null,
        closedPulls: closedPulls?.value ?? [],
        ciRuns: ciRuns?.value ?? [],
        unavailable,
      };
    },

    async fetchCommunity({ owner, repo }, { defaultBranch, forks }) {
      const enc = encodeURIComponent;
      const base = `/repos/${enc(owner)}/${enc(repo)}`;

      /** Any GitHubError gives null and one safe line. Other errors are bugs and are thrown. */
      async function soft<T>(what: string, run: () => Promise<T>): Promise<T | null> {
        try {
          return await run();
        } catch (e) {
          if (!(e instanceof GitHubError)) throw e;
          log(`github: community ${what} unavailable code=${e.code} status=${e.status ?? "none"}`);
          return null;
        }
      }

      const pullsP = soft("pulls", async () => {
        const params = new URLSearchParams({ state: "open", sort: "updated", direction: "desc", per_page: String(OPEN_PULL_SAMPLE) });
        const res = await get(`${base}/pulls?${params.toString()}`, JSON_ACCEPT);
        if (res.status === 404) return []; // Pull requests are disabled.
        if (!res.ok) fail(res);
        return (await parseJson(res, gitHubOpenPullsSchema)).slice(0, OPEN_PULL_SAMPLE);
      });

      const filesP = pullsP.then((pulls) =>
        Promise.all(
          pickCandidatePulls(pulls ?? []).map(async (p) => ({
            number: p.number,
            files: await soft("pull files", async () => {
              const res = await get(`${base}/pulls/${p.number}/files?per_page=${PULL_FILES_LIMIT}`, JSON_ACCEPT);
              if (!res.ok) fail(res);
              return parseJson(res, gitHubPullFilesSchema);
            }),
          })),
        ),
      );

      // Compare the fork's branch with the same name as the upstream default branch (resolved conflict 1).
      const branch = enc(defaultBranch);
      const forksP = Promise.all(
        forks.slice(0, 5).map(async (fullName): Promise<CommunityRaw["forks"][number]> => {
          const forkOwner = enc(fullName.split("/")[0] ?? "");
          const result = await soft<ForkCompareResult>("compare", async () => {
            const path = `${base}/compare/${enc(owner)}:${branch}...${forkOwner}:${branch}?per_page=${COMPARE_COMMITS_PER_PAGE}`;
            const res = await get(path, JSON_ACCEPT);
            if (res.status === 404 || res.status === 422) {
              await res.body?.cancel();
              return { kind: "branch-missing" };
            }
            if (!res.ok) fail(res);
            return { kind: "ok", compare: await parseJson(res, gitHubCompareSchema) };
          });
          return { fullName, result: result ?? { kind: "unavailable" } };
        }),
      );

      const [pulls, pullFiles, forkResults] = await Promise.all([pullsP, filesP, forksP]);
      return { pulls, pullFiles, forks: forkResults };
    },

    async fetchReleases({ owner, repo }) {
      const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=100`;
      const got = await optional("releases", path, async (res) => {
        if (!res.ok) fail(res);
        return parseJson(res, gitHubReleaseListSchema);
      });
      return got === null ? null : got.value;
    },

    async fetchAlternative({ owner, repo }) {
      const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

      /** Any GitHubError gives null and one safe line. Other errors are bugs and are thrown. */
      async function soft<T>(what: string, run: () => Promise<T>): Promise<T | null> {
        try {
          return await run();
        } catch (e) {
          if (!(e instanceof GitHubError)) throw e;
          log(`github: alternative ${what} unavailable code=${e.code} status=${e.status ?? "none"}`);
          return null;
        }
      }

      const found = await soft("repo", async () => {
        const res = await get(base, JSON_ACCEPT);
        if (!res.ok) fail(res);
        return parseJson(res, gitHubAlternativeRepoSchema);
      });
      // No repository answer: the release request is skipped, so a failed alternative costs one call.
      if (found === null) return { repo: null, release: { kind: "unavailable" } };

      const release = await soft<AltRaw["release"]>("release", async () => {
        const res = await get(`${base}/releases/latest`, JSON_ACCEPT);
        if (res.status === 404) {
          await res.body?.cancel();
          return { kind: "none" };
        }
        if (!res.ok) fail(res);
        return { kind: "ok", value: await parseJson(res, gitHubAlternativeReleaseSchema) };
      });
      return { repo: found, release: release ?? { kind: "unavailable" } };
    },

    async searchRepositories(query, { sortByStars = false } = {}) {
      const params = new URLSearchParams({ q: query, per_page: "10" });
      if (sortByStars) {
        params.set("sort", "stars");
        params.set("order", "desc");
      }
      const res = await get(`/search/repositories?${params.toString()}`, JSON_ACCEPT);
      // GitHub answers 422 "Validation Failed" when a repo: qualifier names a repository that does not exist.
      if (res.status === 422) {
        await res.body?.cancel();
        return [];
      }
      if (!res.ok) fail(res);
      return (await parseJson(res, gitHubSearchSchema)).items;
    },

    async fetchRootFile({ owner, repo }, name) {
      // Only the four names in ROOT_FILE_NAMES are ever requested, whatever the caller passes.
      if (!(ROOT_FILE_NAMES as readonly string[]).includes(name)) return { status: "unavailable" };
      try {
        const res = await get(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${name}`, RAW_ACCEPT);
        if (res.status === 404) {
          await res.body?.cancel();
          return { status: "not-found" };
        }
        if (!res.ok) fail(res);
        const declared = Number(res.headers.get("content-length"));
        if (Number.isFinite(declared) && declared > MAX_ROOT_FILE_BYTES) {
          await res.body?.cancel();
          return { status: "too-large" };
        }
        if (res.body === null) return { status: "ok", text: "" };
        // Count bytes as they arrive, so a chunked answer with no content-length is never held in full.
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let total = 0;
        let text = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_ROOT_FILE_BYTES) {
            await reader.cancel();
            return { status: "too-large" };
          }
          text += decoder.decode(value, { stream: true });
        }
        return { status: "ok", text: text + decoder.decode() };
      } catch (e) {
        if (!(e instanceof GitHubError)) throw e;
        log(`github: root file unavailable code=${e.code} status=${e.status ?? "none"}`);
        return { status: "unavailable" };
      }
    },
  };
}
