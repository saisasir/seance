import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

// Linting for Séance (.kiro/specs/lint-setup). Real problems are errors; style is a warning, so `npm run lint` fails
// only on things that are likely bugs. Tests are checked too, with the unused-variable rule relaxed for fixtures.
const config = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: [".next/**", "node_modules/**", "next-env.d.ts", "coverage/**", "case-studies/**", "docs/**", "scripts/**", "benchmark/**"],
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // The code base throws and returns typed errors on purpose. An empty catch is the thing to avoid (no silent catches).
      "no-empty": ["error", { allowEmptyCatch: false }],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-explicit-any": "error",
      // A performance hint, not a bug. The three uses read the browser (the URL hash, a loading timer) once after mount.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "test/**"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];

export default config;
