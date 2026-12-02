import { err, ok, type Result } from "../result";
import { looksLikeLockfile, parseLockfile, type LockParse } from "./lockfile";
import { parseJsonObject, parsePackageJson } from "./packageJson";
import { parsePyproject } from "./pyproject";
import { parseRequirements } from "./requirements";
import { MAX_MANIFEST_BYTES, MAX_PACKAGES, type ManifestError, type ManifestPackage, type ManifestFormat, type ParsedManifest, type RawParse } from "./types";

export * from "./types";

export type ManifestFile = { name?: string; text: string };
export type ParseOptions = { filename?: string; includeDev?: boolean };

const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

/** The format a file name points to, or null when the name says nothing. */
function formatFromName(name: string | undefined): ManifestFormat | null {
  const n = (name ?? "").toLowerCase().split(/[\\/]/).pop() ?? "";
  if (n === "package-lock.json" || n === "npm-shrinkwrap.json") return "package-lock.json";
  if (n === "package.json") return "package.json";
  if (n.endsWith(".toml")) return "pyproject.toml";
  if (n.endsWith(".txt")) return "requirements.txt";
  return null;
}

type Parsed = { raw: RawParse; lock: LockParse | null };

function parseOne(file: ManifestFile): Result<Parsed, ManifestError> {
  const named = formatFromName(file.name);
  const text = file.text.replace(/^\uFEFF/, "");
  let format = named;
  if (format === null) {
    const first = text.trimStart()[0];
    if (first === "{") format = "package.json"; // refined below by content
    else if (/\[project\]|\[tool\.poetry|\[dependency-groups\]/.test(text)) format = "pyproject.toml";
    else if (text.trim() !== "") format = "requirements.txt";
  }
  if (format === null) return err({ code: "UNKNOWN_FORMAT" });
  if (format === "package.json" || format === "package-lock.json") {
    const obj = parseJsonObject(text);
    if (obj === null) return err({ code: named === null && text.trimStart()[0] !== "{" ? "UNKNOWN_FORMAT" : "UNREADABLE" });
    if (format === "package-lock.json" || (named === null && looksLikeLockfile(obj))) {
      const lock = parseLockfile(obj);
      return ok({ raw: lock, lock });
    }
    return ok({ raw: parsePackageJson(obj), lock: null });
  }
  if (format === "pyproject.toml") return ok({ raw: parsePyproject(text), lock: null });
  const raw = parseRequirements(text);
  // Text with no named requirement and no file name is not a requirements file: it is something we do not know.
  if (named === null && raw.packages.length === 0) return err({ code: "UNKNOWN_FORMAT" });
  return ok({ raw, lock: null });
}

/**
 * Parses one or more manifest files that belong together (the GitHub intake reads a package.json and its lockfile).
 * Never throws. A lockfile next to a package.json supplies the installed versions.
 */
export function parseManifestFiles(files: readonly ManifestFile[], options: { includeDev?: boolean } = {}): Result<ParsedManifest, ManifestError> {
  const { includeDev = false } = options;
  if (files.length === 0) return err({ code: "UNKNOWN_FORMAT" });
  for (const f of files) {
    // A string is never shorter than its UTF-8 bytes divided by 3, but never longer than them: so over the cap in characters is over in bytes.
    if (f.text.length > MAX_MANIFEST_BYTES || bytesOf(f.text) > MAX_MANIFEST_BYTES) return err({ code: "TOO_LARGE" });
  }
  const parsed: Parsed[] = [];
  let firstError: ManifestError | null = null;
  for (const f of files) {
    const r = parseOne(f);
    if (r.ok) parsed.push(r.value);
    else firstError ??= r.error;
  }
  if (parsed.length === 0) return err(firstError ?? { code: "UNKNOWN_FORMAT" });

  // The package.json decides the list when there is one. Otherwise the first file does.
  const lock = parsed.find((p) => p.lock !== null)?.lock ?? null;
  const main = parsed.find((p) => p.raw.format !== "package-lock.json") ?? parsed[0];
  if (main === undefined) return err({ code: "UNKNOWN_FORMAT" });
  let list: ManifestPackage[] = main.raw.packages;
  if (lock !== null && main.raw.format === "package.json") {
    list = list.map((p) => {
      const v = lock.installedByName.get(p.name);
      return p.privateOrLocal || v === undefined ? p : { ...p, installed: v };
    });
  }

  // One entry per ecosystem and name. A runtime entry wins over a dev entry.
  const unique = new Map<string, ManifestPackage>();
  for (const p of list) {
    const key = `${p.ecosystem}\u0000${p.name}`;
    const have = unique.get(key);
    if (have === undefined || (have.kind === "dev" && p.kind === "runtime")) unique.set(key, p);
  }
  const all = [...unique.values()];
  const runtime = all.filter((p) => p.kind === "runtime");
  const dev = all.filter((p) => p.kind === "dev");
  const checked = includeDev ? [...runtime, ...dev] : runtime;
  if (checked.length === 0 && dev.length === 0) return err({ code: "NO_PACKAGES" });
  return ok({
    format: main.raw.format,
    packages: checked.slice(0, MAX_PACKAGES),
    skipped: Math.max(0, checked.length - MAX_PACKAGES),
    devPackages: includeDev ? [] : dev.slice(0, MAX_PACKAGES),
    ignored: main.raw.ignored,
  });
}

/** Parses one pasted or uploaded manifest. The format comes from the file name, or from the content. */
export function parseManifest(text: string, options: ParseOptions = {}): Result<ParsedManifest, ManifestError> {
  return parseManifestFiles([{ ...(options.filename !== undefined && { name: options.filename }), text }], { ...(options.includeDev !== undefined && { includeDev: options.includeDev }) });
}
