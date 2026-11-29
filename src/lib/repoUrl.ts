import type { UrlRejectReason } from "./errors";
import { err, ok, type Result } from "./result";

export type RepoRef = { owner: string; repo: string };

export const MAX_URL_LENGTH = 2048;

// Characters allowed anywhere in the input. Everything else (whitespace, %, \, @, quotes, <>) is rejected.
const SAFE_CHARS = /^[A-Za-z0-9\-._~/:?#=&+]*$/;
const GITHUB_PREFIX = /^https:\/\/(?:www\.)?github\.com(\/.*)?$/i;

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

export function isValidOwner(owner: string): boolean {
  return OWNER_RE.test(owner);
}

export function isValidRepo(repo: string): boolean {
  return REPO_RE.test(repo) && repo !== "." && repo !== ".." && !/\.git$/i.test(repo);
}

export function parseRepoUrl(input: string): Result<RepoRef, UrlRejectReason> {
  const trimmed = input.trim();
  if (trimmed.length === 0) return err("MISSING_PARTS");
  if (trimmed.length > MAX_URL_LENGTH || !SAFE_CHARS.test(trimmed)) return err("UNSAFE_CHARACTERS");

  const match = GITHUB_PREFIX.exec(trimmed);
  if (!match) return err("NOT_GITHUB");

  const path = (match[1] ?? "").split(/[?#]/, 1)[0] ?? "";
  const segments = path.split("/").filter((s) => s.length > 0);
  const owner = segments[0];
  let repo = segments[1];
  if (owner === undefined || repo === undefined) return err("MISSING_PARTS");

  if (/\.git$/i.test(repo)) repo = repo.slice(0, -4);
  if (repo.length === 0) return err("MISSING_PARTS");
  if (!isValidOwner(owner) || !isValidRepo(repo)) return err("UNSAFE_CHARACTERS");

  return ok({ owner, repo });
}

export function formatRepoUrl(owner: string, repo: string): string {
  return `https://github.com/${owner}/${repo}`;
}

/** Cache key. GitHub owner and repo names are case-insensitive. */
export function repoKey({ owner, repo }: RepoRef): string {
  return `${owner}/${repo}`.toLowerCase();
}
