"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { EMPTY_URL_MESSAGE } from "@/lib/copy";
import { messageFor } from "@/lib/errors";
import { EXAMPLE_GRAVES } from "@/lib/examples";
import { formatRepoUrl, parseRepoUrl, type RepoRef } from "@/lib/repoUrl";

/** The URL field, the Summon button, and the example graves. Validates with the same parser as the server. */
export function HomeForm({ onSummon }: { onSummon: (ref: RepoRef) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [inputId, hintId, errorId, gravesId] = [`${id}-url`, `${id}-hint`, `${id}-error`, `${id}-graves`];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (value.trim() === "") {
      setError(EMPTY_URL_MESSAGE);
      inputRef.current?.focus();
      return;
    }
    const parsed = parseRepoUrl(value);
    if (!parsed.ok) {
      setError(messageFor("INVALID_URL", parsed.error));
      inputRef.current?.focus();
      return;
    }
    setError(null);
    onSummon(parsed.value);
  }

  function pickExample(ref: RepoRef) {
    setValue(formatRepoUrl(ref.owner, ref.repo));
    setError(null);
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div>
          <label htmlFor={inputId} className="block font-typewriter text-lg">
            GitHub repository URL
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="https://github.com/owner/repo"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${hintId} ${errorId}` : hintId}
            className="mt-2 min-h-12 w-full rounded-sm border-2 border-ink bg-paper-light px-4 py-3 font-typewriter text-base text-ink shadow-card transition placeholder:text-ink-soft focus:border-rust aria-[invalid=true]:border-rust"
          />
          <p id={hintId} className="mt-2 text-sm text-ink-soft">
            Public repositories only. No login, no tricks.
          </p>
          {error && (
            <p id={errorId} role="alert" className="mt-3 rounded-sm border-2 border-l-8 border-rust bg-paper-light px-3 py-2 text-sm">
              <span aria-hidden="true">✕ </span>
              {error}
            </p>
          )}
        </div>
        <button
          type="submit"
          className="min-h-12 rounded-sm border-2 border-rust-dark bg-rust px-6 py-3 font-typewriter text-lg font-bold uppercase tracking-widest text-paper-light shadow-stamp transition hover:bg-rust-dark active:translate-y-px"
        >
          Summon
        </button>
      </form>

      <div role="group" aria-labelledby={gravesId} className="border-t-2 border-dashed border-line pt-5">
        <p id={gravesId} className="font-typewriter text-lg">
          Try a famous grave
        </p>
        <ul className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {EXAMPLE_GRAVES.map((grave) => (
            <li key={`${grave.owner}/${grave.repo}`}>
              <button
                type="button"
                onClick={() => pickExample(grave)}
                className="min-h-11 w-full rounded-sm border-2 border-dashed border-line-strong bg-paper px-4 py-2 text-left text-sm transition hover:border-solid hover:border-ink hover:bg-paper-deep sm:w-auto"
              >
                <span className="block font-semibold">
                  {grave.owner}/{grave.repo}
                </span>
                <span className="block text-xs text-ink-soft">{grave.blurb}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
