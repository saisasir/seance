import type { z } from "zod";
import { communityReportSchema, type CommunityReport } from "@/lib/communityFixes";
import { apiErrorSchema } from "@/lib/report";
import { err, ok, type Result } from "@/lib/result";
import type { UiError } from "./reportApi";

// Report sections that load after the certificate, from POST /api/report/{part}. Same rules as reportApi.ts:
// validate with Zod, never throw.

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Loads one section. The page binds the repository URL; the section passes its abort signal. */
export type PartLoader<T> = (signal: AbortSignal) => Promise<Result<T, UiError>>;

export type ReportParts = { community?: PartLoader<CommunityReport> };

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    // Handled by the caller: an unreadable body falls back to the HTTP status.
    return undefined;
  }
}

export async function fetchPart<S extends z.ZodType>(
  part: "community",
  schema: S,
  url: string,
  options: { fetch?: FetchLike; signal?: AbortSignal } = {},
): Promise<Result<z.infer<S>, UiError>> {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  let res: Response;
  try {
    res = await doFetch(`/api/report/${part}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      ...(options.signal && { signal: options.signal }),
    });
  } catch {
    return err({ code: "OFFLINE" });
  }
  const body = await readJson(res);
  if (res.ok) {
    const parsed = schema.safeParse(body);
    return parsed.success ? ok(parsed.data) : err({ code: "INTERNAL_ERROR" });
  }
  const apiError = apiErrorSchema.safeParse(body);
  if (apiError.success) return err({ code: apiError.data.error.code });
  return err({ code: res.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR" });
}

/** The loaders the report page uses for a repository URL. */
export function reportPartsFor(url: string, options: { fetch?: FetchLike } = {}): ReportParts {
  return {
    community: (signal) => fetchPart("community", communityReportSchema, url, { ...options, signal }),
  };
}
