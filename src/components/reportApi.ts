import type { UiErrorCode } from "@/lib/copy";
import type { AiFailureReason } from "@/lib/errors";
import { apiErrorSchema, reportSchema, type Report } from "@/lib/report";
import { err, ok, type Result } from "@/lib/result";

/** A UI error code, plus why the AI failed when the code is AI_FAILED (signal-depth). */
export type UiError = { code: UiErrorCode; aiReason?: AiFailureReason };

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
): Promise<Result<Report, UiError>> {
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
    return err({ code: "OFFLINE" });
  }

  const body = await readJson(res);

  if (res.ok) {
    const parsed = reportSchema.safeParse(body);
    return parsed.success ? ok(parsed.data) : err({ code: "INTERNAL_ERROR" });
  }

  const apiError = apiErrorSchema.safeParse(body);
  if (apiError.success) {
    const { code, reason } = apiError.data.error;
    return err(code === "AI_FAILED" && reason ? { code, aiReason: reason } : { code });
  }
  return err({ code: res.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR" });
}
