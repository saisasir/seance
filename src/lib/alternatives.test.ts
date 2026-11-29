import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  finalizeAlternatives,
  MAX_ALTERNATIVE_SEARCHES,
  MIN_STARS,
  MIN_STARS_BY_NAME,
  normalizeName,
  pickMatch,
  proposedSlug,
  searchQueryFor,
  type SearchOutcome,
} from "./alternatives";
import type { GitHubSearchItem } from "./schemas";

const item = (overrides: Partial<GitHubSearchItem> = {}): GitHubSearchItem => ({
  full_name: "microsoft/vscode",
  name: "vscode",
  html_url: "https://github.com/microsoft/vscode",
  stargazers_count: 190_000,
  archived: false,
  fork: false,
  private: false,
  ...overrides,
});
const alt = (name: string, repo?: string) => ({ name, oneLiner: `${name} does the job.`, ...(repo !== undefined && { repo }) });

describe("proposedSlug", () => {
  it.each([
    ["microsoft/vscode", "microsoft/vscode"],
    ["https://github.com/zed-industries/zed", "zed-industries/zed"],
    ["  microsoft/vscode  ", "microsoft/vscode"],
    ["unknown", null],
    ["", null],
    ["microsoft", null],
    ["a/b/c", null],
    ["owner/..", null],
    ["-owner/repo", null],
    ["owner/re po", null],
    ["repo:evil/thing", null],
  ])("%j -> %j", (repo, expected) => {
    expect(proposedSlug(alt("X", repo))).toBe(expected);
  });
});

describe("searchQueryFor", () => {
  it("searches the exact repository when the model named one", () => {
    expect(searchQueryFor(alt("VS Code", "microsoft/vscode"))).toBe("repo:microsoft/vscode");
  });

  it("searches by cleaned name otherwise, without qualifiers smuggled in through the name", () => {
    expect(searchQueryFor(alt("Zed"))).toBe("Zed in:name fork:false archived:false");
    expect(searchQueryFor(alt('Zed" repo:evil/x stars:>1'))).toBe("Zed repo evil x stars 1 in:name fork:false archived:false");
  });

  it("does not search when nothing usable is left", () => {
    expect(searchQueryFor(alt("!!!"))).toBeNull();
  });
});

describe("pickMatch", () => {
  it("matches the exact repository, ignoring case", () => {
    expect(pickMatch(alt("VS Code", "Microsoft/VSCode"), [item()])).toEqual(item());
  });

  it("rejects forks, archived, private, and little-known repositories", () => {
    const slugged = alt("VS Code", "microsoft/vscode");
    expect(pickMatch(slugged, [item({ fork: true })])).toBeNull();
    expect(pickMatch(slugged, [item({ archived: true })])).toBeNull();
    expect(pickMatch(slugged, [item({ private: true })])).toBeNull();
    expect(pickMatch(slugged, [item({ stargazers_count: MIN_STARS - 1 })])).toBeNull();
    expect(pickMatch(slugged, [item({ stargazers_count: MIN_STARS })])).not.toBeNull();
  });

  it("matches a name search only on the same name and with more stars", () => {
    const zed = item({ full_name: "zed-industries/zed", name: "zed", html_url: "https://github.com/zed-industries/zed", stargazers_count: 95_000 });
    expect(pickMatch(alt("Zed"), [zed])).toEqual(zed);
    expect(pickMatch(alt("Zed"), [{ ...zed, stargazers_count: MIN_STARS_BY_NAME - 1 }])).toBeNull();
    expect(pickMatch(alt("Visual Studio Code"), [item({ name: "visual-studio-code-theme", stargazers_count: 9000 })])).toBeNull();
    expect(pickMatch(alt("Visual Studio Code"), [item({ name: "visual-studio-code", stargazers_count: 9000 })])).not.toBeNull();
  });

  it("normalizes names", () => {
    expect(normalizeName("Visual Studio Code")).toBe(normalizeName("visual-studio-code"));
  });
});

describe("finalizeAlternatives", () => {
  it("keeps found ones with a link, keeps failed searches unverified, and drops the rest", () => {
    const alts = [alt("Found", "a/found"), alt("Missing", "b/missing"), alt("Errored", "c/errored")];
    const outcomes: SearchOutcome[] = [
      { kind: "found", item: item({ html_url: "https://github.com/a/found" }) },
      { kind: "not_found" },
      { kind: "error" },
    ];
    expect(finalizeAlternatives(alts, outcomes)).toEqual([
      { name: "Found", oneLiner: "Found does the job.", verified: true, url: "https://github.com/a/found" },
      { name: "Errored", oneLiner: "Errored does the job.", verified: false, url: null },
    ]);
  });

  it("checks at most 3 alternatives", () => {
    const alts = Array.from({ length: 5 }, (_, i) => alt(`Alt ${i}`));
    const outcomes: SearchOutcome[] = alts.map(() => ({ kind: "error" }));
    expect(finalizeAlternatives(alts, outcomes)).toHaveLength(MAX_ALTERNATIVE_SEARCHES);
  });
});

describe("P8: alternatives that fail verification never appear in the final report", () => {
  const outcome: fc.Arbitrary<SearchOutcome> = fc.oneof(
    fc.constant({ kind: "not_found" } as const),
    fc.constant({ kind: "error" } as const),
    fc.stringMatching(/^[a-z]{1,10}\/[a-z]{1,10}$/).map((slug) => ({
      kind: "found" as const,
      item: item({ full_name: slug, html_url: `https://github.com/${slug}` }),
    })),
  );
  const proposal = fc.record({ name: fc.string({ minLength: 1, maxLength: 20 }), oneLiner: fc.string({ minLength: 1, maxLength: 40 }) });

  it("keeps exactly the found and errored ones, in order, with links only on found ones", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(proposal, outcome), { maxLength: 6 }), (pairs) => {
        const alts = pairs.map(([a]) => a);
        const outcomes = pairs.map(([, o]) => o);
        const result = finalizeAlternatives(alts, outcomes);

        const kept = pairs.slice(0, MAX_ALTERNATIVE_SEARCHES).filter(([, o]) => o.kind !== "not_found");
        expect(result).toHaveLength(kept.length);
        result.forEach((r, i) => {
          const [a, o] = kept[i]!;
          expect(r.name).toBe(a.name);
          expect(r.verified).toBe(o.kind === "found");
          expect(r.url).toBe(o.kind === "found" ? o.item.html_url : null);
        });
      }),
    );
  });
});
