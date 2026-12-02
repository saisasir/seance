import { entriesOf } from "./packageJson";
import { isExactNpmVersion, npmPackage } from "./spec";
import type { ManifestPackage, RawParse } from "./types";

const NODE_MODULES = "node_modules/";

/** The parse of a lockfile: the direct packages, and every top-level installed version by name. */
export type LockParse = RawParse & { installedByName: Map<string, string> };

function versionOf(entry: unknown): string | null {
  const v = entriesOf(entry).get("version");
  return typeof v === "string" && isExactNpmVersion(v) ? v : null;
}

/**
 * v2 and v3 have a `packages` map whose "" entry is the project and whose "node_modules/name" entries are installed
 * packages. v1 has a `dependencies` map. Only top-level installs count: "node_modules/a/node_modules/b" is not listed.
 */
export function parseLockfile(obj: Record<string, unknown>): LockParse {
  const installedByName = new Map<string, string>();
  const links = new Set<string>();
  const packages: ManifestPackage[] = [];
  let ignored = 0;
  const pkgMap = entriesOf(obj.packages);

  if (pkgMap.size > 0) {
    for (const [key, entry] of pkgMap) {
      if (!key.startsWith(NODE_MODULES)) continue;
      const name = key.slice(NODE_MODULES.length);
      if (name.includes(NODE_MODULES)) continue;
      if (entriesOf(entry).get("link") === true) links.add(name);
      const v = versionOf(entry);
      if (v !== null) installedByName.set(name, v);
    }
    const root = entriesOf(pkgMap.get(""));
    const add = (field: string, kind: "runtime" | "dev") => {
      for (const [name, spec] of entriesOf(root.get(field))) {
        if (typeof spec !== "string") {
          ignored += 1;
          continue;
        }
        const pkg = npmPackage(name, links.has(name) ? "link:" : spec, kind, installedByName.get(name) ?? null);
        packages.push(links.has(name) ? { ...pkg, requested: spec } : pkg);
      }
    };
    add("dependencies", "runtime");
    add("optionalDependencies", "runtime");
    add("devDependencies", "dev");
    return { format: "package-lock.json", packages, ignored, installedByName };
  }

  // v1: every top-level entry. A version that is not an exact version (a git URL, a file path) is a private or local source.
  const runtime: ManifestPackage[] = [];
  const dev: ManifestPackage[] = [];
  for (const [name, entry] of entriesOf(obj.dependencies)) {
    const raw = entriesOf(entry).get("version");
    if (typeof raw !== "string") {
      ignored += 1;
      continue;
    }
    const isDev = entriesOf(entry).get("dev") === true;
    const v = isExactNpmVersion(raw) ? raw : null;
    if (v !== null) installedByName.set(name, v);
    (isDev ? dev : runtime).push(npmPackage(name, raw, isDev ? "dev" : "runtime", v));
  }
  return { format: "package-lock.json", packages: [...runtime, ...dev], ignored, installedByName };
}

/** Looks like a lockfile rather than a package.json. */
export function looksLikeLockfile(obj: Record<string, unknown>): boolean {
  return obj.lockfileVersion !== undefined || (obj.packages !== undefined && obj.dependencies === undefined && obj.devDependencies === undefined);
}
