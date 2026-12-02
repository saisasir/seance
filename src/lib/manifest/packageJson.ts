import { npmPackage } from "./spec";
import type { ManifestPackage, RawParse } from "./types";

/** JSON.parse that gives null instead of throwing (a bad file, or nesting deeper than the stack allows). */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    // Not JSON: the caller reports UNREADABLE.
    return null;
  }
}

/** The own entries of a JSON object as a Map, so a key such as "__proto__" is only data. */
export function entriesOf(value: unknown): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const [k, v] of Object.entries(value)) out.set(k, v);
  return out;
}

/** dependencies and optionalDependencies are runtime, devDependencies are dev. peerDependencies are not installed by the project. */
export function parsePackageJson(obj: Record<string, unknown>): RawParse {
  const packages: ManifestPackage[] = [];
  let ignored = 0;
  const read = (field: string, kind: "runtime" | "dev") => {
    for (const [name, spec] of entriesOf(obj[field])) {
      if (typeof spec !== "string") {
        ignored += 1;
        continue;
      }
      packages.push(npmPackage(name, spec, kind));
    }
  };
  read("dependencies", "runtime");
  read("optionalDependencies", "runtime");
  read("devDependencies", "dev");
  return { format: "package.json", packages, ignored };
}
