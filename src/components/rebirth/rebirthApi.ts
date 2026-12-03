import { ownDependenciesReportSchema, type OwnDependenciesReport } from "@/lib/ownDependencies";
import { vitalSignsSchema, type VitalSigns } from "@/lib/schemas";
import { apiErrorSchema } from "@/lib/report";
import { err, ok, type Result } from "@/lib/result";
import { fetchPart } from "../reportParts";
import type { UiError } from "../reportApi";

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Reads a JSON body. A body that is not JSON (such as a proxy's error page) gives `undefined`. */
async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    // Handled by the caller: an unreadable body falls back to the HTTP status.
    return undefined;
  }
}

/**
 * Asks the existing POST /api/vitals for a repository's verified facts and validates the answer with Zod.
 * Never throws: every failure becomes a typed UI error code. No new route is involved.
 */
export async function fetchRebirthVitals(
  url: string,
  options: { fetch?: FetchLike; signal?: AbortSignal } = {},
): Promise<Result<VitalSigns, UiError>> {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  let res: Response;
  try {
    res = await doFetch("/api/vitals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      ...(options.signal && { signal: options.signal }),
    });
  } catch {
    // fetch only rejects when the request never got an answer, or when the caller aborted it.
    return err({ code: "OFFLINE" });
  }
  const body = await readJson(res);
  if (res.ok) {
    const parsed = vitalSignsSchema.safeParse(body);
    return parsed.success ? ok(parsed.data) : err({ code: "INTERNAL_ERROR" });
  }
  const apiError = apiErrorSchema.safeParse(body);
  if (apiError.success) return err({ code: apiError.data.error.code });
  return err({ code: res.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR" });
}

/**
 * Asks the existing POST /api/report/dependencies for the names in the repository's root dependency files. This is an
 * optional extra: the caller treats any failure as "Séance did not read the dependency files". Never throws.
 */
export function fetchRebirthDependencies(
  url: string,
  options: { fetch?: FetchLike; signal?: AbortSignal } = {},
): Promise<Result<OwnDependenciesReport, UiError>> {
  return fetchPart("dependencies", ownDependenciesReportSchema, url, options);
}
