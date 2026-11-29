import { z } from "zod";
import { autopsySchema } from "./autopsy";
import { AI_FAILURE_REASONS, ERROR_CODES } from "./errors";
import { gitHubRepoUrl, vitalSignsSchema } from "./schemas";

/** The autopsy after Séance's checks: verified alternatives, and room for the notes the checks add. */
export const reportAutopsySchema = autopsySchema.extend({
  modernAlternatives: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        oneLiner: z.string().min(1).max(160),
        verified: z.boolean(),
        url: gitHubRepoUrl.nullable(),
      }),
    )
    .max(3),
  evidence: z.array(z.string().min(1).max(200)).min(1).max(12),
});
export type ReportAutopsy = z.infer<typeof reportAutopsySchema>;

export const aiFailureSchema = z.object({ reason: z.enum(AI_FAILURE_REASONS) });

/**
 * The report's fields, without the cross-field check. Kept separate because Zod cannot omit fields from a
 * refined schema (sampleReports needs that).
 */
export const reportObjectSchema = z.object({
  vitals: vitalSignsSchema,
  /**
   * Null when the AI step failed. The numbers, status, score, and evidence never depend on the AI, so the report
   * still shows them. See .kiro/specs/signal-depth, Requirement 5.3.
   */
  autopsy: reportAutopsySchema.nullable(),
  aiAvailable: z.boolean(),
  /** Why the AI step failed, when aiAvailable is false. Only the reason word, never the provider's text. */
  aiFailure: aiFailureSchema.optional(),
  /** Set when the live request failed and a report saved earlier was served instead. */
  savedExample: z.object({ savedAt: z.iso.datetime({ offset: true }) }).optional(),
});

/** The body of a successful POST /api/autopsy. The browser validates it before rendering. */
export const reportSchema = reportObjectSchema.superRefine((r, ctx) => {
  if (r.aiAvailable !== (r.autopsy !== null)) {
    ctx.addIssue({ code: "custom", path: ["aiAvailable"], message: "aiAvailable must be true exactly when there is an autopsy" });
  }
  if (r.aiAvailable && r.aiFailure) {
    ctx.addIssue({ code: "custom", path: ["aiFailure"], message: "a report with an autopsy has no AI failure" });
  }
});
export type Report = z.infer<typeof reportSchema>;

/** The body of a failed API call. `reason` is set only for AI_FAILED. */
export const apiErrorSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string(), reason: z.enum(AI_FAILURE_REASONS).optional() }),
});
