import { countClasses, type CheckupEvent, type CheckupRow } from "@/lib/checkup";
import { encodeEvent } from "@/lib/ndjson";

/** A finished row. Override what a test cares about. */
export function row(over: Partial<CheckupRow> = {}): CheckupRow {
  return {
    ecosystem: "NPM",
    name: "left-pad",
    requested: "^1.0.0",
    installed: null,
    kind: "runtime",
    privateOrLocal: false,
    class: "Healthy",
    recommendation: "Keep",
    reasons: ["Installed version unknown, checked the latest version.", "No advisories found on the latest version in OSV."],
    evidence: [
      { source: "manifest", fact: "Installed version unknown, checked the latest version." },
      { source: "osv.dev", fact: "No advisories found on the latest version in OSV." },
    ],
    deepLabel: "not deep-checked",
    latestVersion: "1.3.0",
    weeklyDownloads: 1200,
    sourceRepo: "acme/left-pad",
    sourceRepoVerified: false,
    advisoryIds: [],
    ...over,
  };
}

export const startEvent = (total: number, over: Partial<Extract<CheckupEvent, { type: "start" }>> = {}): CheckupEvent => ({
  type: "start",
  total,
  skipped: 0,
  devListed: 0,
  ignored: 0,
  format: "package.json",
  ...over,
});

export function doneEvent(rows: CheckupRow[], over: Partial<Extract<CheckupEvent, { type: "done" }>> = {}): CheckupEvent {
  return {
    type: "done",
    counts: countClasses(rows),
    notDeepChecked: rows.filter((r) => r.deepLabel === "not deep-checked").length,
    deepChecked: rows.filter((r) => r.deepLabel === "deep-checked").length,
    budgetReached: false,
    timedOut: 0,
    ...over,
  };
}

/** A scripted NDJSON stream as a fetch Response. `chunks` are cut anywhere, to test chunk boundaries. */
export function ndjsonResponse(events: CheckupEvent[], options: { cut?: number; truncate?: boolean } = {}): Response {
  let text = events.map(encodeEvent).join("");
  if (options.truncate) text = text.slice(0, Math.max(0, text.length - 15));
  const size = options.cut ?? 40;
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  for (let i = 0; i < text.length; i += size) parts.push(encoder.encode(text.slice(i, i + size)));
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of parts) controller.enqueue(p);
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
}
