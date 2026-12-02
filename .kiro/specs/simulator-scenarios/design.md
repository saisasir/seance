# Design: Simulator scenarios
Extends `resurrection-simulator`. `scenariosFor`, `simulate` and `SCENARIO_IDS` keep their behaviour and their tests.
- `src/lib/simulator.ts`: `simulate` is split into `applyTicked` (the inputs after the ticks, and what was applied, ignored or not measured) and `buildResult` (the numbers). No change of behaviour.
- `src/lib/simulatorExtras.ts` (pure):
  - `extraScenariosFor(v, extras)` returns the extra scenarios: `adopt-fork` (kind "score"), `update-dependencies` and `replace-deprecated` (kind "risk-only"). A scenario is left out while its data is still loading (the prop is undefined).
  - `simulateWithExtras(v, ticked, extras)` returns a `SimulationResult` plus the extra ids applied and ignored. Only `adopt-fork` edits an input: `daysSinceLastActivity = min(current, days since the fork's last commit)`.
  - `remainingRisks(v, ticked, extras)` returns `{ remaining, cleared }`. Lines come from the inputs after the ticks. `cleared` holds the dependency lines that a ticked risk-only scenario removed.
- `src/components/Simulator.tsx`: optional `ecosystem` and `community` props. The list gets the fork scenario. A second group inside the panel holds the two risk-only checkboxes. The panel sits under the result.
- `src/components/DeathCertificate.tsx`: reads the ecosystem and community parts with `usePart` (the loaders are shared, so there is no extra request) and passes them. Loading and no loader give undefined, a failed load gives "unavailable".
```ts
type SimulatorExtras = { ecosystem?: EcosystemReport | "unavailable"; community?: CommunityReport | "unavailable" };
type RiskLine = { id: string; kind: "risk" | "unknown"; text: string; next: string };
```
Fork choice: the fork finding with `dateKind === "last-commit"` and the newest date. A fork dated by its last push is not used, because a push is not proof of a commit by a person.
The fork days are counted from `vitals.fetchedAt`, the same moment as the real activity days, so the two are comparable.
