import { z } from "zod";
import { validPackageName, validVersion } from "./ecosystem";
import { ECOSYSTEMS, MAX_PACKAGES, type Ecosystem } from "./manifest/types";
import { err, ok, type Result } from "./result";

// A share link for a check-up: the package names and exact versions, in the URL hash. Not the file.
// The hash is read by the browser only, and is sent to the server only as the body of a re-run request.
// See .kiro/specs/dependency-checkup, Requirement 4.

export type ShareEntry = { ecosystem: Ecosystem; name: string; version: string | null };
export type ShareError = "EMPTY" | "TOO_LARGE" | "INVALID";

/** The longest hash that is encoded or decoded, in characters. */
export const MAX_HASH_CHARS = 8 * 1024;
const PREFIX = "c=";
const CODE = { NPM: "N", PYPI: "P" } as const;
const FROM_CODE = { N: "NPM", P: "PYPI" } as const;

const entrySchema = z.tuple([z.enum(["N", "P"]), z.string().min(1).max(214), z.string().max(100).nullable()]);
const listSchema = z.array(entrySchema).min(1).max(MAX_PACKAGES);

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const binary = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Not valid base64 or not valid UTF-8: the caller reports INVALID.
    return null;
  }
}

type Shareable = { ecosystem: Ecosystem; name: string; installed: string | null; privateOrLocal: boolean };

/**
 * The hash for a list of results, as "c=...". Private and local packages are left out, and so is any name that is
 * not a valid registry name. `omitted` counts what was left out, for the page to say so.
 */
export function encodeShare(rows: readonly Shareable[]): { hash: string; included: number; omitted: number } {
  const entries: [string, string, string | null][] = [];
  for (const r of rows) {
    if (r.privateOrLocal || !validPackageName(r.name) || !ECOSYSTEMS.includes(r.ecosystem)) continue;
    const version = r.installed !== null && validVersion(r.installed) ? r.installed : null;
    entries.push([CODE[r.ecosystem], r.name, version]);
  }
  let kept = entries.slice(0, MAX_PACKAGES);
  let hash = PREFIX + toBase64Url(JSON.stringify(kept));
  while (hash.length > MAX_HASH_CHARS && kept.length > 0) {
    kept = kept.slice(0, Math.floor(kept.length * 0.8));
    hash = PREFIX + toBase64Url(JSON.stringify(kept));
  }
  return { hash: kept.length === 0 ? "" : hash, included: kept.length, omitted: rows.length - kept.length };
}

/** Reads a hash ("#c=..." or "c=..."). Every value is validated: nothing in a link is trusted. */
export function decodeShare(hash: string): Result<ShareEntry[], ShareError> {
  if (hash.length > MAX_HASH_CHARS + 1) return err("TOO_LARGE");
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  if (body === "") return err("EMPTY");
  if (!body.startsWith(PREFIX)) return err("INVALID");
  const json = fromBase64Url(body.slice(PREFIX.length));
  if (json === null) return err("INVALID");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    // Not JSON: the link was cut or edited.
    return err("INVALID");
  }
  const parsed = listSchema.safeParse(value);
  if (!parsed.success) return err("INVALID");
  const out: ShareEntry[] = [];
  const seen = new Set<string>();
  for (const [code, name, version] of parsed.data) {
    if (!validPackageName(name)) return err("INVALID");
    if (version !== null && !validVersion(version)) return err("INVALID");
    const key = `${code}\u0000${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ecosystem: FROM_CODE[code], name, version });
  }
  return ok(out);
}

/** The page address that re-runs a result. The hash stays in the browser. */
export const sharePath = (hash: string): string => (hash === "" ? "/checkup" : `/checkup#${hash}`);
