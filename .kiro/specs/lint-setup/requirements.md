# Requirements: Lint setup

The project had TypeScript strict mode and tests but no linter. This adds ESLint with the Next.js rules. It changes no runtime code.

1. `npm run lint` SHALL run ESLint over `src` and `test`, and exit non-zero only for errors.
2. Rules that find likely bugs SHALL be errors: Next's core-web-vitals and TypeScript rules, `no-empty` (no silent catches, from `tech.md`), and `no-explicit-any`.
3. Style and performance hints SHALL be warnings: unused variables (a leading `_` is allowed), `console.log`, and React's `set-state-in-effect` hint.
4. Tests SHALL be linted, with unused variables off and `any` as a warning.
5. `npm run check` SHALL run the typecheck, the linter and the tests in that order, and a save hook (`.kiro/hooks/lint-on-save.json`) SHALL lint each saved TypeScript file, so lint errors are seen when they are made.
6. The two dev dependencies added (`eslint`, `eslint-config-next`) were approved by the project owner on 2026-12-02. No runtime dependency was added.