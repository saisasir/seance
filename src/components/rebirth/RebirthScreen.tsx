"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { messageFor } from "@/lib/errors";
import { parseRepoUrl } from "@/lib/repoUrl";
import {
  DEPS_FAILED,
  DEPS_LOADING,
  GENERATE,
  GHOST_INTAKE,
  MAP_TAB,
  REBIRTH_BACK,
  REBIRTH_EMPTY_URL,
  REBIRTH_INTAKE_HEADING,
  REBIRTH_INTAKE_TAB,
  REBIRTH_LOAD,
  REBIRTH_LOADING,
  REBIRTH_LOADING_ANNOUNCEMENT,
  REBIRTH_TAGLINE,
  REBIRTH_TITLE,
  REBIRTH_URL_HINT,
  REBIRTH_URL_LABEL,
  rebirthError,
} from "@/lib/rebirthCopy";
import { CaseFile } from "../CaseFile";
import { FactsPreview } from "./FactsPreview";
import { PromptPreview } from "./PromptPreview";
import { RebirthGhost } from "./RebirthGhost";
import { useRebirth } from "./useRebirth";
import { WorkflowMap } from "./WorkflowMap";

const LINK = "font-typewriter text-sm font-bold underline decoration-2 underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2";

/**
 * The Rebirth page: one repository in, a Markdown prompt out. Séance does not run the investigation the prompt asks for
 * (.kiro/specs/rebirth-prompt). Nothing the user types is stored.
 */
export function RebirthScreen() {
  const { state, load, generate } = useRebirth();
  const id = useId();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const factsHeading = useRef<HTMLHeadingElement>(null);
  const promptHeading = useRef<HTMLHeadingElement>(null);
  const ids = { input: `${id}-url`, hint: `${id}-hint`, error: `${id}-error` };

  const loaded = state.phase === "ready";
  const hasPrompt = state.phase === "ready" && state.prompt !== null;
  // Move focus to the new content so a keyboard or screen-reader user lands on it.
  useEffect(() => {
    if (loaded && !hasPrompt) factsHeading.current?.focus();
  }, [loaded, hasPrompt, state]);
  useEffect(() => {
    if (hasPrompt) promptHeading.current?.focus();
  }, [hasPrompt]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (url.trim() === "") {
      setError(REBIRTH_EMPTY_URL);
      inputRef.current?.focus();
      return;
    }
    const parsed = parseRepoUrl(url);
    if (!parsed.ok) {
      setError(messageFor("INVALID_URL", parsed.error));
      inputRef.current?.focus();
      return;
    }
    setError(null);
    void load(parsed.value);
  }

  const busy = state.phase === "loading";
  return (
    <div className="flex flex-col gap-8">
      <header>
        <Link href="/" className={LINK}>
          {REBIRTH_BACK}
        </Link>
        <h1 className="mt-4 font-typewriter text-4xl font-bold tracking-tight sm:text-6xl">{REBIRTH_TITLE}</h1>
        <p className="mt-3 max-w-xl text-lg text-ink-soft">{REBIRTH_TAGLINE}</p>
      </header>

      <CaseFile tab={REBIRTH_INTAKE_TAB} className="w-full max-w-2xl">
        <div className="flex flex-col gap-5">
          <RebirthGhost line={GHOST_INTAKE} />
          <h2 className="font-typewriter text-2xl font-bold">{REBIRTH_INTAKE_HEADING}</h2>
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <div>
              <label htmlFor={ids.input} className="block font-typewriter text-lg">
                {REBIRTH_URL_LABEL}
              </label>
              <input
                ref={inputRef}
                id={ids.input}
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="https://github.com/owner/repo"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${ids.hint} ${ids.error}` : ids.hint}
                className="mt-2 min-h-12 w-full rounded-sm border-2 border-ink bg-paper-light px-4 py-3 font-typewriter text-base text-ink shadow-card transition placeholder:text-ink-soft focus:border-rust aria-[invalid=true]:border-rust"
              />
              <p id={ids.hint} className="mt-2 text-sm text-ink-soft">
                {REBIRTH_URL_HINT}
              </p>
              {error && (
                <p id={ids.error} role="alert" className="mt-3 rounded-sm border-2 border-l-8 border-rust bg-paper-light px-3 py-2 text-sm">
                  <span aria-hidden="true">✕ </span>
                  {error}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 rounded-sm border-2 border-rust-dark bg-rust px-6 py-3 font-typewriter text-lg font-bold uppercase tracking-widest text-paper-light shadow-stamp transition hover:bg-rust-dark active:translate-y-px disabled:opacity-60"
            >
              {REBIRTH_LOAD}
            </button>
          </form>

          {busy && (
            <p role="status" aria-label={REBIRTH_LOADING_ANNOUNCEMENT} className="font-typewriter text-base">
              {REBIRTH_LOADING}
            </p>
          )}
          {state.phase === "error" && (
            <p role="alert" data-error-code={state.code} className="rounded-sm border-2 border-l-8 border-rust bg-paper-light px-3 py-2 text-sm">
              {rebirthError(state.code)}
            </p>
          )}
          {state.phase === "ready" && (
            <>
              <FactsPreview ref={factsHeading} vitals={state.vitals} />
              {state.deps.phase === "loading" && (
                <p role="status" className="text-sm text-ink-soft">
                  {DEPS_LOADING}
                </p>
              )}
              {state.deps.phase === "done" && state.deps.report === null && (
                <p role="status" className="text-sm text-ink-soft">
                  {DEPS_FAILED}
                </p>
              )}
              {state.prompt === null && (
                <button
                  type="button"
                  onClick={generate}
                  disabled={state.deps.phase === "loading"}
                  className="min-h-12 self-start rounded-sm border-2 border-rust-dark bg-rust px-6 py-3 font-typewriter text-base font-bold uppercase tracking-widest text-paper-light shadow-stamp transition hover:bg-rust-dark active:translate-y-px disabled:opacity-60"
                >
                  {GENERATE}
                </button>
              )}
            </>
          )}
        </div>
      </CaseFile>

      {state.phase === "ready" && state.prompt !== null && (
        <CaseFile tab="Rebirth prompt" className="w-full">
          <PromptPreview ref={promptHeading} prompt={state.prompt} />
        </CaseFile>
      )}

      <CaseFile tab={MAP_TAB} className="w-full">
        <WorkflowMap
          vitals={state.phase === "ready" ? state.vitals : null}
          dependencies={state.phase === "ready" && state.deps.phase === "done" ? state.deps.report : null}
        />
      </CaseFile>
    </div>
  );
}
