import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { doneEvent, row, startEvent } from "../../test/checkupFixtures";
import { endOfStream, INITIAL_STATE, reduceEvent, type CheckupEvent } from "./checkup";
import { createLineSplitter, encodeEvent, MAX_LINE_CHARS, parseLine } from "./ndjson";

// .kiro/specs/dependency-checkup, Requirement 3 and property P9.
const events: CheckupEvent[] = [
  startEvent(2),
  { type: "package", row: row({ name: "a" }) },
  { type: "package", row: row({ name: "b", class: "Unknown", recommendation: null }) },
  { type: "deep", ecosystem: "NPM", name: "a", row: row({ name: "a", class: "Watch", recommendation: "Monitor", deepLabel: "deep-checked" }) },
  doneEvent([row()]),
  { type: "error", code: "INTERNAL_ERROR" },
];
const text = events.map(encodeEvent).join("");

function runChunks(chunks: string[]): { events: CheckupEvent[]; dropped: number } {
  const s = createLineSplitter();
  const out = { events: [] as CheckupEvent[], dropped: 0 };
  for (const c of chunks) {
    const r = s.push(c);
    out.events.push(...r.events);
    out.dropped += r.dropped;
  }
  const last = s.flush();
  out.events.push(...last.events);
  out.dropped += last.dropped;
  return out;
}

describe("line splitter", () => {
  it("reads whole lines", () => {
    expect(runChunks([text])).toEqual({ events, dropped: 0 });
  });
  it("joins a line that is cut between chunks, even inside a character", () => {
    expect(runChunks(text.match(/[\s\S]{1,7}/g) ?? [])).toEqual({ events, dropped: 0 });
    expect(runChunks(text.split(""))).toEqual({ events, dropped: 0 });
  });
  it("reads a last line that has no newline when the stream ends", () => {
    expect(runChunks([text.trimEnd()])).toEqual({ events, dropped: 0 });
  });
  it("drops invalid JSON, unknown events and wrong shapes, and keeps going", () => {
    const bad = ["{ not json", '{"type":"nope"}', '{"type":"package","row":{"name":1}}', "[]", "null", '"text"', "42"];
    const r = runChunks([bad.join("\n") + "\n" + encodeEvent(events[0] as CheckupEvent)]);
    expect(r.events).toEqual([events[0]]);
    expect(r.dropped).toBe(bad.length);
  });
  it("drops an over-long line, skips the rest of it, and reads the next line", () => {
    const s = createLineSplitter(100);
    const long = "x".repeat(500);
    const a = s.push(long.slice(0, 250));
    const b = s.push(long.slice(250) + "\n" + encodeEvent(events[0] as CheckupEvent));
    expect(a.dropped + b.dropped).toBe(1);
    expect(b.events).toEqual([events[0]]);
  });
  it("parseLine refuses a line over the limit", () => {
    expect(parseLine(" ".repeat(MAX_LINE_CHARS + 1))).toBeNull();
  });
  it("P9: any cut of the same stream gives the same events", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: text.length }), { maxLength: 30 }), (cuts) => {
        const points = [...new Set(cuts)].sort((a, b) => a - b);
        const chunks: string[] = [];
        let from = 0;
        for (const p of points) {
          chunks.push(text.slice(from, p));
          from = p;
        }
        chunks.push(text.slice(from));
        expect(runChunks(chunks)).toEqual({ events, dropped: 0 });
      }),
    );
  });
  it("never throws on any input", () => {
    fc.assert(fc.property(fc.array(fc.string(), { maxLength: 20 }), (chunks) => void runChunks(chunks)));
  });
});

describe("parseLine length cap", () => {
  it("drops a valid event that is padded past the line limit, and keeps the same event at the limit", () => {
    const line = encodeEvent(startEvent(1)).trimEnd();
    expect(parseLine(line)).not.toBeNull();
    expect(parseLine(line + " ".repeat(MAX_LINE_CHARS))).toBeNull();
    expect(parseLine(line + " ".repeat(MAX_LINE_CHARS - line.length))).not.toBeNull();
  });
});

describe("reducer", () => {
  it("builds state from events, and a deep event replaces its row", () => {
    const state = events.slice(0, 5).reduce(reduceEvent, INITIAL_STATE);
    expect(state.phase).toBe("done");
    expect(state.rows.map((r) => [r.name, r.class])).toEqual([["a", "Watch"], ["b", "Unknown"]]);
  });
  it("an end of stream before done or error is an interruption", () => {
    const state = events.slice(0, 2).reduce(reduceEvent, INITIAL_STATE);
    expect(endOfStream(state).phase).toBe("interrupted");
    expect(endOfStream(events.slice(0, 5).reduce(reduceEvent, INITIAL_STATE)).phase).toBe("done");
  });
  it("an event for an unknown row changes nothing", () => {
    const e: CheckupEvent = { type: "deep", ecosystem: "NPM", name: "zzz", row: row({ name: "zzz" }) };
    expect(reduceEvent(INITIAL_STATE, e)).toBe(INITIAL_STATE);
  });
});
