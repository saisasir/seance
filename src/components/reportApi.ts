import type { UiErrorCode } from "@/lib/copy";
import { apiErrorSchema, reportSchema, type Report } from "@/lib/report";
import { err, ok, type Result } from "@/lib/result";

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
 * Asks POST /api/autopsy for a report and validates the answer with Zod.
 * Never throws: every failure becomes a typed UI error code.
 */
export async function fetchReport(
  url: string,
  options: { fetch?: FetchLike; signal?: AbortSignal } = {},
): Promise<Result<Report, UiErrorCode>> {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));

  let res: Response;
  try {
    res = await doFetch("/api/autopsy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      ...(options.signal && { signal: options.signal }),
    });
  } catch {
    // fetch only rejects when the request never got an answer, or when the caller aborted it.
    return err("OFFLINE");
  }

  const body = await readJson(res);

  if (res.ok) {
    const parsed = reportSchema.safeParse(body);
    return parsed.success ? ok(parsed.data) : err("INTERNAL_ERROR");
  }

  const apiError = apiErrorSchema.safeParse(body);
  if (apiError.success) return err(apiError.data.error.code);
  return err(res.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR");
}
