# Tasks: Lint setup

- [x] 1. `eslint.config.mjs` (flat config), `lint` script, two dev dependencies.
- [x] 2. First run found 4 errors. One was a test helper parameter named `use` (renamed). Three were React's `set-state-in-effect` hint on code that reads the URL hash or a timer once after mount, so that rule is a warning with the reason in the config.
- [x] 3. Result: 0 errors, 3 warnings. Full test run and typecheck pass.