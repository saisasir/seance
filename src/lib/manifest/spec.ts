import { validPackageName } from "../ecosystem";
import type { ManifestPackage } from "./types";

// Small helpers shared by the parsers. No pattern here can backtrack badly: every one is anchored and has bounded repeats.

const PREFIXES = ["file:", "link:", "workspace:", "git+", "git:", "git@", "github:", "gitlab:", "bitbucket:", "gist:", "npm:", "http:", "https:", "ssh:", "ftp:"];

/** An npm spec that does not name a registry version: a file, link, workspace, git or URL spec, a path, or a GitHub "user/repo". */
export function isPrivateNpmSpec(spec: string): boolean {
  const s = spec.trim().toLowerCase();
  if (PREFIXES.some((p) => s.startsWith(p))) return true;
  // A registry range never holds a slash, a colon or a backslash. "user/repo#branch" and "./x" and "C:\x" do.
  return s.includes("/") || s.includes(":") || s.includes("\\") || s.startsWith("~/") || s.startsWith(".");
}

const EXACT_NPM = /^\d{1,9}\.\d{1,9}\.\d{1,9}(?:[-+][A-Za-z0-9.+_-]{0,64})?$/;
/** "1.2.3" or "1.2.3-beta.1": a single exact version. A range, a tag or an "x" is not. */
export const isExactNpmVersion = (s: string): boolean => EXACT_NPM.test(s);

const EXACT_PYPI = /^\d[A-Za-z0-9.+_!-]{0,63}$/;
/** "1.2" or "1.2.3rc1": digits first, no operator and no wildcard. */
export const isExactPypiVersion = (s: string): boolean => EXACT_PYPI.test(s);

/** PEP 503: lowercase, and every run of "-", "_" and "." becomes one "-". */
export function normalisePypiName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}

/** A PEP 508 name: a letter or digit first, then letters, digits, ".", "_" and "-". At most 100 characters. */
export function isPypiName(name: string): boolean {
  if (name.length === 0 || name.length > 100) return false;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    const alnum = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
    if (alnum) continue;
    if (i > 0 && (c === 46 || c === 95 || c === 45)) continue;
    return false;
  }
  return true;
}

export function npmPackage(name: string, requested: string, kind: "runtime" | "dev", installedFromLock: string | null = null): ManifestPackage {
  const spec = requested.slice(0, 300);
  const priv = !validPackageName(name) || isPrivateNpmSpec(spec);
  const installed = priv ? null : (installedFromLock ?? (isExactNpmVersion(spec) ? spec : null));
  return { ecosystem: "NPM", name: name.slice(0, 214), requested: spec, installed, kind, privateOrLocal: priv };
}

export function pypiPackage(rawName: string, requested: string, kind: "runtime" | "dev", opts: { priv?: boolean; installed?: string | null } = {}): ManifestPackage {
  const name = normalisePypiName(rawName);
  const spec = requested.slice(0, 300);
  const priv = opts.priv === true || !isPypiName(rawName);
  return { ecosystem: "PYPI", name: name.slice(0, 100), requested: spec, installed: priv ? null : (opts.installed ?? null), kind, privateOrLocal: priv };
}
