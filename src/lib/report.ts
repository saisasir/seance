import { z } from "zod";
import { autopsySchema } from "./autopsy";
import { ERROR_CODES } from "./errors";
import { vitalSignsSchema } from "./schemas";

/** The body of a successful POST /api/autopsy. The browser validates it before rendering. */
export const reportSchema = z.object({ vitals: vitalSignsSchema, autopsy: autopsySchema });
export type Report = z.infer<typeof reportSchema>;

/** The body of a failed API call. */
export const apiErrorSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
});
