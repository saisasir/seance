import "server-only";
import type { z } from "zod";
import type { RepoRef } from "@/lib/repoUrl";
import {
  gitHubCommitsSchema,
  gitHubForksSchema,
  gitHubIssuesSchema,
  gitHubReadmeSchema,
  gitHubRepoSchema,
} from "@/lib/schemas";
import { COMMIT_LIMIT, selectForks, selectIssues, truncateReadme, type RepoSnapshot } from "@/lib/vitals";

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
};

export type GitHubClient = { fetchSnapshot(ref: RepoRef): Promise<RepoSnapshot> };

const JSON_ACCEPT = "application/vnd.github+json";
const RAW_ACCEPT = "application/vnd.github.raw+json";

export function createGitHubClient(options: GitHubClientOptions): GitHubClient {
  const { fetch: fetchFn, token, timeoutMs = 10_000, baseUrl = "https://api.github.com" } = options;

  async function get(path: string, accept: string): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: accept,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "seance",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await fetchFn(`${baseUrl}${path}`, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (cause) {
      // fetch only throws for network failures and timeouts.
      throw new GitHubError("NETWORK_ERROR", null, { cause });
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

      // allSettled + fixed order: the reported error never depends on which request finished first.
      const [r, c, i, f, m] = await Promise.allSettled([repoP, commitsP, issuesP, forksP, readmeP]);
      if (r.status === "rejected") throw r.reason;
      if (c.status === "rejected") throw c.reason;
      if (i.status === "rejected") throw i.reason;
      if (f.status === "rejected") throw f.reason;
      if (m.status === "rejected") throw m.reason;

      return { repo: r.value, commits: c.value, issues: i.value, forks: f.value, readme: m.value };
    },
  };
}
