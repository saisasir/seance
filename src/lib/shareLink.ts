import type { RepoRef } from "./repoUrl";

/** Path of the report page for a repo. Owner and repo are already validated, so encoding is a safety net. */
export function reportPath({ owner, repo }: RepoRef): string {
  return `/report/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

export function shareUrl(origin: string, ref: RepoRef): string {
  return `${origin}${reportPath(ref)}`;
}
