// Words for the timeline history and the simulator extras. Facts stay plain; see voice.md.
// (.kiro/specs/timeline-history, .kiro/specs/simulator-scenarios)
export const HISTORY_COPY = {
  heading: "More from the morgue records",
  verified: "Verified",
  inferred: "Inferred",
  releasesHeading: "Release history",
  releasesLoading: "Digging up the release list...",
  releasesIdle: "This view does not load release history. Open the live report to see it.",
  releasesError: "The release list could not be loaded. Séance could not reach its own server. Reload the page to try again.",
  releasesChart: "Releases per year",
  releasesChartNote: "Counted from the dated releases GitHub listed. Years with no release show zero.",
  releaseSource: "Source: GitHub releases.",
  allReleases: (n: number) => `All ${n} release events`,
  prerelease: "pre-release",
  contributorsHeading: "Contributors per year",
  contributorsNote: "Distinct people with a commit in that year.",
  issuesHeading: "Issues",
  pullsHeading: "Pull requests",
  archiveHeading: "Archive",
  method:
    "Dates come from GitHub. Releases are read from one GitHub request for the latest 100. The date a repository was archived is not available from GitHub, so none is shown.",
} as const;
export const SIMULATOR_EXTRA_COPY = {
  risksHeading: "Remaining risks and next steps",
  risksIntro: "Hypothetical. This is what stays true if you made the ticked fixes. It does not change the real score.",
  riskFixesLabel: "Fixes that remove risks, not points",
  riskFixesNote: "These do not change the score. They only remove lines from the list below.",
  stillTrue: "Still true",
  unknown: "Unknown",
  next: "Next step",
  clearedHeading: "Hypothetically cleared",
  listLabel: "Remaining risks",
} as const;
