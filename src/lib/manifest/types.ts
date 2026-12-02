// What the manifest parsers produce. Pure types: see .kiro/specs/dependency-checkup.
export const ECOSYSTEMS = ["NPM", "PYPI"] as const;
export type Ecosystem = (typeof ECOSYSTEMS)[number];

export const MANIFEST_FORMATS = ["package.json", "package-lock.json", "requirements.txt", "pyproject.toml"] as const;
export type ManifestFormat = (typeof MANIFEST_FORMATS)[number];

/** The input is refused above this many bytes. */
export const MAX_MANIFEST_BYTES = 200 * 1024;
/** At most this many packages are kept. */
export const MAX_PACKAGES = 150;

export type ManifestPackage = {
  ecosystem: Ecosystem;
  /** npm name as written, or the PEP 503 normalised PyPI name. */
  name: string;
  /** The spec string as written in the manifest. */
  requested: string;
  /** An exact version, or null when only a range (or nothing) is known. */
  installed: string | null;
  kind: "runtime" | "dev";
  /** A file, link, workspace, git, URL or path spec, or a name that is not a registry name. Never sent to any service. */
  privateOrLocal: boolean;
};

export type ManifestErrorCode = "TOO_LARGE" | "UNREADABLE" | "UNKNOWN_FORMAT" | "NO_PACKAGES";
export type ManifestError = { code: ManifestErrorCode };

export type ParsedManifest = {
  format: ManifestFormat;
  /** The packages to check, at most MAX_PACKAGES. Runtime first. */
  packages: ManifestPackage[];
  /** Packages dropped because of the cap. */
  skipped: number;
  /** Dev packages that were listed but not checked, because dev checking is off. */
  devPackages: ManifestPackage[];
  /** Lines or entries that were not packages (options, editable installs, bad values). */
  ignored: number;
};

/** What a single-file parser returns, before the cap and the dev toggle are applied. */
export type RawParse = { format: ManifestFormat; packages: ManifestPackage[]; ignored: number };
