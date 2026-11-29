import { z } from "zod";
import { autopsySchema } from "./autopsy";
import { ERROR_CODES } from "./errors";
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

/** The body of a successful POST /api/autopsy. The browser validates it before rendering. */
export const reportSchema = z.object({
  vitals: vitalSignsSchema,
  autopsy: reportAutopsySchema,
  /** Set when the live request failed and a report saved earlier was served instead. */
  savedExample: z.object({ savedAt: z.iso.datetime({ offset: true }) }).optional(),
});
export type Report = z.infer<typeof reportSchema>;

/** The body of a failed API call. */
export const apiErrorSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
});
