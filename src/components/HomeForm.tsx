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
          <label htmlFor={inputId} className="block font-serif text-lg">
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
            className="mt-2 min-h-12 w-full rounded-lg border-2 border-bone-dim bg-crypt-950 px-4 py-3 text-base text-bone placeholder:text-bone-dim aria-[invalid=true]:border-glow"
          />
          <p id={hintId} className="mt-2 text-sm text-bone-dim">
            Public repositories only. No login, no tricks.
          </p>
          {error && (
            <p id={errorId} role="alert" className="mt-3 rounded-lg border-2 border-glow bg-crypt-950 px-3 py-2 text-sm">
              <span aria-hidden="true">✕ </span>
              {error}
            </p>
          )}
        </div>
        <button
          type="submit"
          className="min-h-12 rounded-lg bg-glow px-6 py-3 text-base font-bold text-crypt-950 shadow-glow hover:brightness-110"
        >
          Summon
        </button>
      </form>

      <div role="group" aria-labelledby={gravesId} className="border-t border-crypt-700 pt-5">
        <p id={gravesId} className="font-serif text-lg">
          Try a famous grave
        </p>
        <ul className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {EXAMPLE_GRAVES.map((grave) => (
            <li key={`${grave.owner}/${grave.repo}`}>
              <button
                type="button"
                onClick={() => pickExample(grave)}
                className="min-h-11 w-full rounded-lg border-2 border-bone-dim px-4 py-2 text-left text-sm hover:border-glow hover:text-glow sm:w-auto"
              >
                <span className="block font-semibold">
                  {grave.owner}/{grave.repo}
                </span>
                <span className="block text-xs text-bone-dim">{grave.blurb}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
