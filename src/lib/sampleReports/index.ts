import { z } from "zod";
import type { RepoRef } from "../repoUrl";
import { repoKey } from "../repoUrl";
import { reportAutopsySchema, reportObjectSchema, type Report } from "../report";
import atom from "./atom__atom.json";
import phantomjs from "./ariya__phantomjs.json";
import jsonJs from "./douglascrockford__JSON-js.json";

/**
 * Saved reports for the three example graves, served when a live request for one of them fails.
 * scripts/generate-samples.ts writes these files from real data. Until it runs, each file is a
 * "not generated" marker and there is nothing to fall back to.
 */
const FILES: Record<string, unknown> = {
  "atom/atom": atom,
  "ariya/phantomjs": phantomjs,
  "douglascrockford/json-js": jsonJs,
};

export const notGeneratedSchema = z.object({ notGenerated: z.literal(true) });

/** A saved example always has the coroner's notes: a report without them is never saved (signal-depth). */
export const savedReportFileSchema = z.object({
  savedAt: z.iso.datetime({ offset: true }),
  report: reportObjectSchema
    .omit({ savedExample: true, aiFailure: true })
    .extend({ autopsy: reportAutopsySchema, aiAvailable: z.literal(true) }),
});
export type SavedReportFile = z.infer<typeof savedReportFileSchema>;

export const sampleFileName = ({ owner, repo }: RepoRef) => `${owner}__${repo}.json`;

/** The keys (lowercase owner/repo) that have a sample file, generated or not. */
export const SAMPLE_KEYS = Object.keys(FILES);

/** A saved report ready to serve, marked with when it was saved. Null when none was generated or the file is invalid. */
export function parseSavedReport(raw: unknown): Report | null {
  const parsed = savedReportFileSchema.safeParse(raw);
  return parsed.success ? { ...parsed.data.report, savedExample: { savedAt: parsed.data.savedAt } } : null;
}

export type SavedReports = { get(key: string): Report | null };

export const savedExampleReports: SavedReports = {
  get: (key) => parseSavedReport(FILES[key]),
};

/** For tests: every raw file, keyed like SAMPLE_KEYS. */
export const RAW_SAMPLE_FILES: Readonly<Record<string, unknown>> = FILES;

export { repoKey };
