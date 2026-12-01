# Design: Resurrection simulator

`src/lib/simulator.ts` is pure. `src/components/Simulator.tsx` is a client component mounted in the Revival Score section, below the gauge, for dead projects.

```ts
scoreInputsFrom(v: VitalSigns): ScoreInputs        // the same inputs the real score used
baselineMatches(v): boolean                        // revivalScore(inputs, status) equals v.revival
scenariosFor(v): Scenario[]                        // id, title, assumption, available, reason, measured
simulate(v, ticked: ScenarioId[]): SimulationResult // baseline, simulated, delta, parts[], applied[], notMeasured[]
```

Each scenario is a small function from `ScoreInputs` to `ScoreInputs`: fresh activity sets `daysSinceLastActivity` to 0, license sets `hasLicense`, answer-issues sets `percentUnansweredIssues` to 0, triage sets `backlog` to at most 3, fix-CI sets `ciStatus` to "passing", unarchive sets `archived` to false. Test coverage returns its input unchanged and is listed in `notMeasured`.

The open backlog input is `backlog.openIssues + backlog.openPullRequests`, the same number the vital signs used. Unknown inputs (null) stay unknown unless a ticked scenario sets them.

No service, no route, no new request. The section count stays at 15.