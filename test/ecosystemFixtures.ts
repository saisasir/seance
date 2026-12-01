import type { EcosystemRaw, Fetched, RawPackage } from "../src/lib/ecosystem";

// Shared by the ecosystem record tests. The clock is fixed so ages are exact.

export const NOW = new Date("2026-06-15T12:00:00Z");

export const ok = <T>(value: T): Fetched<T> => ({ status: "ok", value });
export const NOT_FOUND: Fetched<never> = { status: "not-found" };
export const UNAVAILABLE: Fetched<never> = { status: "unavailable" };

/** A package with nothing wrong: published 45 days before NOW, MIT, no advisories, 5,000 weekly downloads. */
export const rawPackage = (overrides: Partial<RawPackage> = {}): RawPackage => ({
  ref: { system: "NPM", name: "widget" },
  package: ok({
    versions: [
      { versionKey: { version: "1.1.0" }, publishedAt: "2026-03-01T00:00:00Z" },
      { versionKey: { version: "1.2.0" }, publishedAt: "2026-05-01T00:00:00Z", isDefault: true },
    ],
  }),
  latestVersion: "1.2.0",
  version: ok({ publishedAt: "2026-05-01T00:00:00Z", licenses: ["MIT"] }),
  advisories: [],
  downloads: ok(5000),
  ...overrides,
});

export const rawRecord = (overrides: Partial<EcosystemRaw> = {}): EcosystemRaw => ({
  project: ok({
    scorecard: {
      date: "2026-06-01T00:00:00Z",
      overallScore: 7.2,
      checks: [
        { name: "Maintained", score: 10 },
        { name: "Code-Review", score: -1 },
      ],
    },
  }),
  mapped: ok({ total: 1 }),
  packages: [rawPackage()],
  ...overrides,
});

/** A package whose latest version was published `days` days before NOW. */
export const publishedDaysAgo = (days: number): string => new Date(NOW.getTime() - days * 86_400_000).toISOString();
