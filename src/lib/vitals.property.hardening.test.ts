import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { botCommitAt, commitAt, NOW, snapshot } from "../../test/fixtures";
import type { GitHubCommit } from "./schemas";
import { computeVitalSigns } from "./vitals";

const DAY_MS = 86_400_000;
const ref = { owner: "acme", repo: "widget" };
const dateWithin = (days: number) =>
  fc.integer({ min: -2, max: days }).map((d) => new Date(NOW.getTime() - d * DAY_MS).toISOString());

const human = dateWithin(4000).map((d) => commitAt(d));
const bot = fc
  .tuple(dateWithin(4000), fc.constantFrom("dependabot[bot]", "renovate[bot]", "github-actions[bot]", "Some-Bot[BOT]"), fc.boolean())
  .map(([date, login, typed]): GitHubCommit =>
    typed ? botCommitAt(date, login) : { author: null, commit: { author: { date, name: login }, committer: { date } } },
  );

describe("P6: bot-only commits never change the real-commit numbers", () => {
  it("leaves daysSinceLastRealCommit, lastRealCommitDate, and commitsPerYear unchanged", () => {
    fc.assert(
      fc.property(fc.array(human, { maxLength: 40 }), fc.array(bot, { minLength: 1, maxLength: 40 }), fc.nat(), (humans, bots, seed) => {
        // Interleave the bot commits at positions derived from the seed.
        const mixed = [...humans];
        bots.forEach((b, i) => mixed.splice((seed + i * 7) % (mixed.length + 1), 0, b));

        const without = computeVitalSigns(ref, snapshot({ commits: humans }), NOW);
        const withBots = computeVitalSigns(ref, snapshot({ commits: mixed }), NOW);

        expect(withBots.daysSinceLastRealCommit).toBe(without.daysSinceLastRealCommit);
        expect(withBots.lastRealCommitDate).toBe(without.lastRealCommitDate);
        expect(withBots.commitsPerYear).toEqual(without.commitsPerYear);
        expect(withBots.samples.botCommits).toBe(bots.length);
      }),
    );
  });
});
