"use client";
import { Fragment, useId, useState } from "react";
import type { CheckupRow, CheckupState } from "@/lib/checkup";
import { countClasses, linkableName, rowKey } from "@/lib/checkup";
import { CLASS_GLYPH, CLASS_MEANING, GHOST_RESULTS, INTERRUPTED, NO_RECOMMENDATION } from "@/lib/checkupCopy";
import { encodeShare, sharePath } from "@/lib/checkupShare";
import { osvUrl, registryUrl } from "@/lib/ecosystem";
import { repoFullName } from "@/lib/schemas";
import { buildTriageMd } from "@/lib/triageMd";
import { TRIAGE_CLASSES, type TriageClass } from "@/lib/triage";
import { downloadTextFile } from "../downloadFile";
import { MORE_PILL } from "../styles";
import { CheckupGhost } from "./CheckupGhost";

const BUTTON =
  "min-h-11 rounded-sm border-2 border-ink bg-paper-light px-5 py-2.5 font-typewriter text-base font-bold shadow-stamp transition hover:bg-paper-deep hover:text-rust-dark active:translate-y-px focus-visible:outline-3 focus-visible:outline-offset-2";

/** Each class has a word, a glyph and a border colour. The word and glyph carry the meaning, the colour only helps. */
const CLASS_STYLE: Record<TriageClass, string> = {
  Healthy: "border-stem",
  "Finished-Stable": "border-tab-ink",
  Watch: "border-pumpkin-deep",
  Critical: "border-rust",
  Unknown: "border-dashed border-line-strong",
};

export function ClassBadge({ value }: { value: TriageClass }) {
  return (
    <span data-class={value} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-sm border-2 bg-paper px-2 py-0.5 font-typewriter text-sm font-bold text-ink ${CLASS_STYLE[value]}`}>
      <span aria-hidden="true">{CLASS_GLYPH[value]}</span>
      {value}
    </span>
  );
}

type Link = { label: string; href: string };

/** Every link is built here from validated names and IDs, never taken from text. */
function linksOf(row: CheckupRow): Link[] {
  if (row.privateOrLocal || !linkableName(row.name)) return [];
  const out: Link[] = [];
  const registry = registryUrl(row.ecosystem, row.name);
  if (registry) out.push({ label: row.ecosystem === "NPM" ? "npm page" : "PyPI page", href: registry });
  out.push({ label: "deps.dev page", href: `https://deps.dev/${row.ecosystem === "NPM" ? "npm" : "pypi"}/${encodeURIComponent(row.name)}` });
  if (row.sourceRepo !== null && repoFullName.safeParse(row.sourceRepo).success) out.push({ label: "source repository", href: `https://github.com/${row.sourceRepo}` });
  for (const id of row.advisoryIds) {
    const href = osvUrl(id);
    if (href) out.push({ label: id, href });
  }
  return out;
}

function ExternalLink({ link }: { link: Link }) {
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className="underline decoration-2 underline-offset-2 hover:text-rust-dark focus-visible:outline-3 focus-visible:outline-offset-2">
      {link.label}
    </a>
  );
}

function SummaryBar({ state }: { state: CheckupState }) {
  const counts = state.done?.counts ?? countClasses(state.rows);
  return (
    <section aria-labelledby="checkup-summary" className="rounded-sm border-2 border-ink bg-paper-light p-4 shadow-card dark:border-line-strong">
      <h2 id="checkup-summary" className="font-typewriter text-xl font-bold">
        Summary
      </h2>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {TRIAGE_CLASSES.map((c) => (
          <li key={c} data-testid={`count-${c}`} className="flex flex-col gap-1">
            <ClassBadge value={c} />
            <span className="font-typewriter text-2xl font-bold" aria-label={`${counts[c]} ${c}`}>
              {counts[c]}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-soft">{CLASS_MEANING.Unknown}</p>
    </section>
  );
}

function Notes({ state }: { state: CheckupState }) {
  const s = state.start;
  const d = state.done;
  const notes: string[] = [];
  if (s && s.skipped > 0) notes.push(`${s.skipped} packages beyond the first 150 were not checked.`);
  if (s && s.devListed > 0) notes.push(`${s.devListed} dev dependencies were listed but not checked. Tick "Also check dev dependencies" to include them.`);
  if (s && s.ignored > 0) notes.push(`${s.ignored} lines or entries in the file were not packages and were ignored.`);
  if (d?.budgetReached) notes.push("The GitHub call budget for one scan was reached, so some risky packages were not deep-checked.");
  if (d && d.timedOut > 0) notes.push(`${d.timedOut} packages were not checked because the scan ran out of time. Run it again for the rest.`);
  if (d) notes.push(`${d.deepChecked} packages were deep-checked through GitHub. ${d.notDeepChecked} were classified from registry data only (not deep-checked).`);
  if (notes.length === 0) return null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft" data-testid="checkup-notes">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}

function Actions({ state }: { state: CheckupState }) {
  const [status, setStatus] = useState<string>("");
  const rows = state.rows;
  async function copy() {
    const { hash, omitted } = encodeShare(rows);
    if (hash === "") return setStatus("There is nothing to share: every package here is private or local. Run a scan on registry packages first.");
    const link = `${window.location.origin}${sharePath(hash)}`;
    try {
      if (!navigator.clipboard) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(link);
      setStatus(`Link copied. It holds ${rows.length - omitted} package names and versions, not your file.`);
    } catch {
      // Insecure pages and blocked permissions land here.
      setStatus("The clipboard refused. Use Download TRIAGE.md instead, or try again from a secure page.");
    }
  }
  function download() {
    downloadTextFile("TRIAGE.md", buildTriageMd({ rows, skipped: state.start?.skipped ?? 0, done: state.done, now: new Date() }));
    setStatus(state.phase === "done" ? "Download started. The findings are yours." : "Download started. The scan is not finished, so the file is partial.");
  }
  return (
    <div className="flex flex-wrap items-start gap-3">
      <button type="button" onClick={() => void copy()} disabled={rows.length === 0} className={`${BUTTON} disabled:opacity-60`}>
        Copy share link
      </button>
      <button type="button" onClick={download} disabled={rows.length === 0} className={`${BUTTON} border-rust-dark bg-rust text-paper-light hover:bg-rust-dark hover:text-paper-light disabled:opacity-60`}>
        Download TRIAGE.md
      </button>
      <p role="status" className="min-h-5 basis-full text-sm text-ink-soft">
        {status}
      </p>
    </div>
  );
}

function Detail({ row }: { row: CheckupRow }) {
  const links = linksOf(row);
  return (
    <div data-testid="checkup-detail" className="space-y-3 text-sm">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
        <dt className="font-bold">Requested</dt>
        <dd className="[overflow-wrap:anywhere]">{row.requested || "unknown"}</dd>
        <dt className="font-bold">Installed</dt>
        <dd>{row.installed ?? "unknown (a range, so the latest version was checked)"}</dd>
        <dt className="font-bold">Latest version</dt>
        <dd>{row.latestVersion ?? "unknown"}</dd>
        <dt className="font-bold">Weekly downloads</dt>
        <dd>{row.weeklyDownloads === null ? "unknown" : row.weeklyDownloads.toLocaleString("en-US")}</dd>
        <dt className="font-bold">Deep check</dt>
        <dd data-testid="deep-label">{row.deepLabel}</dd>
        {row.sourceRepo && (
          <>
            <dt className="font-bold">Source repository</dt>
            <dd>{row.sourceRepoVerified ? "listed by deps.dev as verified" : "declared by the package, not verified"}</dd>
          </>
        )}
      </dl>
      <ul className="list-disc space-y-1 pl-5">
        {row.reasons.map((reason, i) => (
          <li key={i}>
            {reason} <span className="text-ink-soft">(source: {row.evidence[i]?.source ?? "unknown"})</span>
          </li>
        ))}
      </ul>
      {links.length > 0 && (
        <p>
          Links:{" "}
          {links.map((l, i) => (
            <Fragment key={l.href}>
              {i > 0 && ", "}
              <ExternalLink link={l} />
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}

function Row({ row, open, toggle, detailId }: { row: CheckupRow; open: boolean; toggle: () => void; detailId: string }) {
  const name = linkableName(row.name) ? row.name : "(invalid name)";
  const short = row.reasons.slice(0, 2).join(" ");
  return (
    <>
      <tr data-testid="checkup-row" data-class={row.class} className="border-t-2 border-dashed border-line align-top">
        <th scope="row" className="py-2 pr-3 text-left font-typewriter font-bold [overflow-wrap:anywhere]">
          {name}
          <span className="block text-xs font-normal text-ink-soft">{row.ecosystem === "NPM" ? "npm" : "PyPI"}{row.kind === "dev" ? ", dev" : ""}</span>
        </th>
        <td className="py-2 pr-3">
          <ClassBadge value={row.class} />
          {row.deepLabel !== "deep-checked" && row.deepLabel !== "not looked up" && <span className="mt-1 block text-xs text-ink-soft">{row.deepLabel}</span>}
        </td>
        <td className="py-2 pr-3">{row.recommendation ?? NO_RECOMMENDATION}</td>
        <td className="py-2 pr-3 text-sm">{short}</td>
        <td className="py-2">
          <button type="button" aria-expanded={open} aria-controls={detailId} onClick={toggle} className={MORE_PILL}>
            {open ? "Hide details" : "Details"}
            <span className="sr-only"> for {name}</span>
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5} id={detailId} className="bg-paper pb-4 pl-4 pr-3 pt-2">
            <Detail row={row} />
          </td>
        </tr>
      )}
    </>
  );
}

/** Streams in: the summary, the filter, the table and the actions. The table is a real table with headers. */
export function CheckupResults({ state }: { state: CheckupState }) {
  const id = useId();
  const [filter, setFilter] = useState<TriageClass | "all">("all");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const counts = countClasses(state.rows);
  const shown = filter === "all" ? state.rows : state.rows.filter((r) => r.class === filter);
  const running = state.phase === "running";

  return (
    <div className="flex flex-col gap-5" data-testid="checkup-results">
      <CheckupGhost line={GHOST_RESULTS} />
      <p role="status" aria-live="polite" className="font-typewriter text-base" data-testid="checkup-progress">
        {running && `Scanning... ${state.rows.length} of ${state.start?.total ?? "?"} packages read.`}
        {state.phase === "done" && `Scan finished. ${state.rows.length} packages read.`}
        {state.phase === "interrupted" && INTERRUPTED}
      </p>
      <SummaryBar state={state} />
      <Notes state={state} />

      <div role="group" aria-label="Filter by class" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")} className={`${MORE_PILL} aria-pressed:bg-ink aria-pressed:text-paper-light`}>
          All ({state.rows.length})
        </button>
        {TRIAGE_CLASSES.map((c) => (
          <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(c)} className={`${MORE_PILL} aria-pressed:bg-ink aria-pressed:text-paper-light`}>
            {c} ({counts[c]})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-sm border-2 border-dashed border-line-strong px-4 py-3">
          {state.rows.length === 0 ? "No packages have been read yet." : `No packages are classed ${filter}. Choose another class, or All.`}
        </p>
      ) : (
        <>
        <div className="relative overflow-x-auto" data-testid="checkup-table-scroll" tabIndex={0} role="region" aria-label="Dependencies table. Scroll sideways to see every column on a small screen.">
          <table className="w-full min-w-[40rem] border-collapse text-left">
            <caption className="sr-only">Dependencies, their health class, recommendation and reasons</caption>
            <thead>
              <tr className="font-typewriter text-sm uppercase tracking-wider">
                <th scope="col" className="pb-2 pr-3">Package</th>
                <th scope="col" className="pb-2 pr-3">Class</th>
                <th scope="col" className="pb-2 pr-3">Recommendation</th>
                <th scope="col" className="pb-2 pr-3">Why</th>
                <th scope="col" className="pb-2"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const key = rowKey(row);
                return <Row key={key} row={row} open={openKey === key} toggle={() => setOpenKey(openKey === key ? null : key)} detailId={`${id}-${key.replace(/[^A-Za-z0-9_-]/g, "_")}`} />;
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-ink-soft sm:hidden" data-testid="checkup-scroll-hint">Swipe the table sideways to see every column.</p>
        </>
      )}
      <Actions state={state} />
    </div>
  );
}
