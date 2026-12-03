import type { z } from "zod";
import { alternativesReportSchema, type AlternativesReport } from "@/lib/alternativesCompare";
import { codeStudyReportSchema, type CodeStudyReport } from "@/lib/codeStudy";
import { communityReportSchema, type CommunityReport } from "@/lib/communityFixes";
import { ecosystemReportSchema, type EcosystemReport } from "@/lib/ecosystem";
import { planReportSchema, type PlanReport } from "@/lib/recoveryPlan";
import { ownDependenciesReportSchema, type OwnDependenciesReport } from "@/lib/ownDependencies";
import { releaseReportSchema, type ReleaseReport } from "@/lib/releaseHistory";
import { apiErrorSchema } from "@/lib/report";
import { err, ok, type Result } from "@/lib/result";
import type { UiError } from "./reportApi";

// Report sections that load after the certificate, from POST /api/report/{part}. Same rules as reportApi.ts:
// validate with Zod, never throw.

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Loads one section. The page binds the repository URL; the section passes its abort signal. */
export type PartLoader<T> = (signal: AbortSignal) => Promise<Result<T, UiError>>;

/** The deeper study modes. Standard is the page's own request. */
export type DeeperMode = "deep" | "extensive";
export type CodeMoreLoader = (mode: DeeperMode, signal: AbortSignal) => Promise<Result<CodeStudyReport, UiError>>;

export type ReportParts = {
  /** The alternatives comparison (.kiro/specs/alternatives-comparison). Asked for with a button, never on page load. */
  alternatives?: PartLoader<AlternativesReport>;
  community?: PartLoader<CommunityReport>;
  /** The code study (.kiro/specs/code-study): the folder map, entry points and up to 12 files read. */
  code?: PartLoader<CodeStudyReport>;
  /** A deeper study (30 or 50 files). Asked for with a button, never on page load. */
  codeMore?: CodeMoreLoader;
  ecosystem?: PartLoader<EcosystemReport>;
  /** The repository's own dependency list, shown inside the ecosystem record (.kiro/specs/own-dependencies). */
  dependencies?: PartLoader<OwnDependenciesReport>;
  /** The release list for the project timeline (.kiro/specs/timeline-history). */
  timeline?: PartLoader<ReleaseReport>;
  plan?: PartLoader<PlanReport>;
};

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    // Handled by the caller: an unreadable body falls back to the HTTP status.
    return undefined;
  }
}

export async function fetchPart<S extends z.ZodType>(
  part: "alternatives" | "code" | "code/deep" | "community" | "ecosystem" | "dependencies" | "timeline" | "plan",
  schema: S,
  url: string,
  options: { fetch?: FetchLike; signal?: AbortSignal; /** Fields sent with the URL, such as the code study's mode. */ extra?: Record<string, string> } = {},
): Promise<Result<z.infer<S>, UiError>> {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  let res: Response;
  try {
    res = await doFetch(`/api/report/${part}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, ...options.extra }),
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
  if (apiError.success) {
    const { code, reason } = apiError.data.error;
    return err(code === "AI_FAILED" && reason ? { code, aiReason: reason } : { code });
  }
  return err({ code: res.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR" });
}

/**
 * One request per page for a part that several cards read (the community and ecosystem sections, the timeline and the
 * simulator). Callers share the answer. The request ignores a caller's abort signal, because another card may still
 * be waiting for it. A failed answer is not kept, so a retry asks again.
 */
export function sharedLoader<T>(load: PartLoader<T>): PartLoader<T> {
  let inflight: Promise<Result<T, UiError>> | null = null;
  return () => {
    if (inflight === null) {
      const own = load(new AbortController().signal);
      inflight = own;
      void own.then((result) => {
        if (!result.ok && inflight === own) inflight = null;
      });
    }
    return inflight;
  };
}
/** The loaders the report page uses for a repository URL. */
export function reportPartsFor(url: string, options: { fetch?: FetchLike } = {}): ReportParts {
  return {
    alternatives: (signal) => fetchPart("alternatives", alternativesReportSchema, url, { ...options, signal }),
    code: (signal) => fetchPart("code", codeStudyReportSchema, url, { ...options, signal }),
    codeMore: (mode, signal) => fetchPart("code/deep", codeStudyReportSchema, url, { ...options, signal, extra: { mode } }),
    community: sharedLoader((signal) => fetchPart("community", communityReportSchema, url, { ...options, signal })),
    ecosystem: sharedLoader((signal) => fetchPart("ecosystem", ecosystemReportSchema, url, { ...options, signal })),
    timeline: sharedLoader((signal) => fetchPart("timeline", releaseReportSchema, url, { ...options, signal })),
    dependencies: (signal) => fetchPart("dependencies", ownDependenciesReportSchema, url, { ...options, signal }),
    plan: (signal) => fetchPart("plan", planReportSchema, url, { ...options, signal }),
  };
}
