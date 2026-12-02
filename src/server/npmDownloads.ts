import "server-only";
import { validPackageName, type Fetched } from "@/lib/ecosystem";
import { npmDownloadsSchema } from "@/lib/schemas";
import type { FetchFn } from "./github";
import { getJson, RegistryError } from "./registryHttp";

// npm weekly downloads. https://github.com/npm/registry/blob/main/docs/download-counts.md
// The only source of download counts: PyPI and the other registries have no official free one.

export const NPM_API_BASE_URL = "https://api.npmjs.org";

export type NpmDownloadsClient = {
  /** Downloads in the last 7 available days. Not-found when npm does not know the package. */
  getWeekly(name: string): Promise<Fetched<number>>;
};

export type NpmDownloadsOptions = { fetch: FetchFn; baseUrl?: string; timeoutMs?: number; /** First wait before a retry. Tests set 0. */ retryDelayMs?: number };

/** A scoped name keeps its "/" and its "@", as npm's documentation shows. Every other character is encoded. */
function npmPath(name: string): string {
  return name
    .split("/")
    .map((segment) => encodeURIComponent(segment).replace(/^%40/, "@"))
    .join("/");
}

export function createNpmDownloadsClient(options: NpmDownloadsOptions): NpmDownloadsClient {
  const { fetch, baseUrl = NPM_API_BASE_URL, timeoutMs = 10_000, retryDelayMs } = options;

  return {
    async getWeekly(name) {
      if (!validPackageName(name)) throw new RegistryError("npm", "INVALID_INPUT");
      const result = await getJson({
        fetch,
        source: "npm",
        baseUrl,
        path: `/downloads/point/last-week/${npmPath(name)}`,
        schema: npmDownloadsSchema,
        timeoutMs,
    ...(retryDelayMs !== undefined && { retryDelayMs }),
      });
      return result.status === "ok" ? { status: "ok", value: result.value.downloads } : result;
    },
  };
}
