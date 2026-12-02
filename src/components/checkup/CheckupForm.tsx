"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { CHECKUP_ERRORS, GHOST_INTAKE, SEND_NOTICE } from "@/lib/checkupCopy";
import type { ShareEntry } from "@/lib/checkupShare";
import { MAX_MANIFEST_BYTES } from "@/lib/manifest/types";
import { parseRepoUrl } from "@/lib/repoUrl";
import { messageFor } from "@/lib/errors";
import { CheckupGhost } from "./CheckupGhost";
import type { CheckupRequest } from "./useCheckup";

type Mode = "paste" | "file" | "github" | "share";

const FIELD =
  "mt-2 w-full rounded-sm border-2 border-ink bg-paper-light px-4 py-3 font-typewriter text-base text-ink shadow-card transition placeholder:text-ink-soft focus:border-rust aria-[invalid=true]:border-rust";
const RADIO_LABEL =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-sm border-2 border-line-strong bg-paper px-3 py-1.5 font-typewriter text-sm font-bold has-[:checked]:border-ink has-[:checked]:bg-marker has-[:checked]:text-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2";

/** The three ways in (and a shared list), the plain notice about what is sent, and the Scan button. */
export function CheckupForm({ onScan, busy, shared }: { onScan: (request: CheckupRequest) => void; busy: boolean; shared: ShareEntry[] | null }) {
  const id = useId();
  const [mode, setMode] = useState<Mode>(shared ? "share" : "paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [url, setUrl] = useState("");
  const [includeDev, setIncludeDev] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const ids = { error: `${id}-error`, notice: `${id}-notice`, text: `${id}-text`, file: `${id}-file`, url: `${id}-url`, mode: `${id}-mode` };
  // A share link may arrive after the first render, so the form follows it once.
  const [sawShared, setSawShared] = useState(shared !== null);
  if (shared !== null && !sawShared) {
    setSawShared(true);
    setMode("share");
  }

  function fail(message: string) {
    setError(message);
    // Move focus to the message so a keyboard or screen-reader user hears it.
    queueMicrotask(() => errorRef.current?.focus());
  }

  async function chooseFile(chosen: File | undefined) {
    setFile(null);
    setError(null);
    if (!chosen) return;
    if (!/\.(json|txt|toml)$/i.test(chosen.name)) return fail(CHECKUP_ERRORS.FILE_TYPE);
    if (chosen.size > MAX_MANIFEST_BYTES) return fail(CHECKUP_ERRORS.FILE_TOO_BIG);
    try {
      setFile({ name: chosen.name, text: await chosen.text() });
    } catch {
      // The browser could not read the file: say what to do instead.
      fail(CHECKUP_ERRORS.FILE_UNREADABLE);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (mode === "share") {
      if (!shared || shared.length === 0) return fail(CHECKUP_ERRORS.BAD_LINK);
      return onScan({ packages: shared.map((s) => ({ ecosystem: s.ecosystem, name: s.name, version: s.version })) });
    }
    if (mode === "github") {
      if (url.trim() === "") return fail(CHECKUP_ERRORS.EMPTY);
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return fail(messageFor("INVALID_URL", parsed.error));
      return onScan({ githubUrl: url.trim(), includeDev });
    }
    const body = mode === "file" ? file?.text : text;
    if (body === undefined || body.trim() === "") return fail(CHECKUP_ERRORS.EMPTY);
    if (body.length > MAX_MANIFEST_BYTES || new TextEncoder().encode(body).length > MAX_MANIFEST_BYTES) return fail(CHECKUP_ERRORS.TOO_LARGE);
    onScan({ manifest: body, ...(mode === "file" && file ? { filename: file.name } : {}), includeDev });
  }

  const modes: { value: Mode; label: string }[] = [
    { value: "paste", label: "Paste a manifest" },
    { value: "file", label: "Choose a file" },
    { value: "github", label: "GitHub repository" },
    ...(shared ? [{ value: "share" as const, label: `Shared list (${shared.length})` }] : []),
  ];

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5" aria-describedby={ids.notice}>
      <CheckupGhost line={GHOST_INTAKE} />
      <fieldset className="min-w-0">
        <legend className="font-typewriter text-lg">Where is the list?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {modes.map((m) => (
            <label key={m.value} className={RADIO_LABEL}>
              <input type="radio" name={ids.mode} value={m.value} checked={mode === m.value} onChange={() => { setMode(m.value); setError(null); }} className="size-4 accent-rust" />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>

      {mode === "paste" && (
        <div>
          <label htmlFor={ids.text} className="block font-typewriter text-lg">
            Manifest text
          </label>
          <textarea
            id={ids.text}
            rows={9}
            value={text}
            onChange={(e) => { setText(e.target.value); setError(null); }}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            placeholder={'{ "dependencies": { "left-pad": "^1.3.0" } }'}
            aria-invalid={error ? true : undefined}
            aria-describedby={ids.notice}
            className={FIELD}
          />
          <p className="mt-2 text-sm text-ink-soft">package.json, package-lock.json, requirements.txt or pyproject.toml, up to 200 KB.</p>
        </div>
      )}
      {mode === "file" && (
        <div>
          <label htmlFor={ids.file} className="block font-typewriter text-lg">
            Manifest file
          </label>
          <input id={ids.file} type="file" accept=".json,.txt,.toml" onChange={(e) => void chooseFile(e.target.files?.[0])} aria-describedby={ids.notice} className={`${FIELD} block`} />
          <p className="mt-2 text-sm text-ink-soft" role="status">
            {file ? `Read ${file.name}. It stays in your browser until you press Scan.` : ".json, .txt or .toml, up to 200 KB. The file is read in your browser."}
          </p>
        </div>
      )}
      {mode === "github" && (
        <div>
          <label htmlFor={ids.url} className="block font-typewriter text-lg">
            GitHub repository URL
          </label>
          <input
            id={ids.url}
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="https://github.com/owner/repo"
            value={url}
            onChange={(e) => { setUrl(e.target.value); setError(null); }}
            aria-invalid={error ? true : undefined}
            aria-describedby={ids.notice}
            className={`${FIELD} min-h-12`}
          />
          <p className="mt-2 text-sm text-ink-soft">Only the root package.json, package-lock.json, requirements.txt and pyproject.toml are read. Public repositories only.</p>
        </div>
      )}
      {mode === "share" && shared && (
        <p className="rounded-sm border-2 border-dashed border-line-strong bg-paper px-4 py-3 text-base">
          This link holds {shared.length} package names and versions. The file itself is not in the link.
        </p>
      )}

      {mode !== "share" && (
        <label className="inline-flex min-h-11 items-center gap-2 text-base">
          <input type="checkbox" checked={includeDev} onChange={(e) => setIncludeDev(e.target.checked)} className="size-5 accent-rust" />
          Also check dev dependencies
        </label>
      )}

      <p id={ids.notice} className="rounded-sm border-l-4 border-rust bg-paper-deep px-4 py-3 text-base leading-relaxed">
        {SEND_NOTICE}
      </p>

      {error && (
        <p ref={errorRef} id={ids.error} role="alert" tabIndex={-1} className="rounded-sm border-2 border-l-8 border-rust bg-paper-light px-3 py-2 text-sm outline-none focus-visible:outline-3 focus-visible:outline-offset-2">
          <span aria-hidden="true">{"\u2715 "}</span>
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="min-h-12 rounded-sm border-2 border-rust-dark bg-rust px-6 py-3 font-typewriter text-lg font-bold uppercase tracking-widest text-paper-light shadow-stamp transition hover:bg-rust-dark active:translate-y-px disabled:cursor-wait disabled:opacity-70"
      >
        {busy ? "Scanning..." : "Scan"}
      </button>
    </form>
  );
}
