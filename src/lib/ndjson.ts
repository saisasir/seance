import { checkupEventSchema, type CheckupEvent } from "./checkup";

// Reads the check-up stream: one JSON event per line. Pure and total: it never throws, and a bad line is dropped.

/** A line longer than this is dropped. The largest real line (one row) is a few kilobytes. */
export const MAX_LINE_CHARS = 256 * 1024;

export type SplitResult = { events: CheckupEvent[]; dropped: number };

/** Encodes one event as a line, with its newline. */
export function encodeEvent(event: CheckupEvent): string {
  return `${JSON.stringify(event)}\n`;
}

/** One line to an event, or null when it is empty, too long, not JSON, or not a known event. */
export function parseLine(line: string): CheckupEvent | null {
  if (line.length === 0 || line.length > MAX_LINE_CHARS) return null;
  let json: unknown;
  try {
    json = JSON.parse(line);
  } catch {
    // A line that is not JSON is dropped and counted by the caller.
    return null;
  }
  const parsed = checkupEventSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * Joins chunks into lines. A line may be cut anywhere between two chunks: the rest of it waits in the buffer until
 * its newline arrives. A line that grows past the limit is dropped, and its remainder is skipped up to the next newline.
 */
export function createLineSplitter(maxChars: number = MAX_LINE_CHARS): { push(chunk: string): SplitResult; flush(): SplitResult } {
  let buffer = "";
  let skipping = false;

  function take(line: string, out: SplitResult): void {
    if (line.trim() === "") return;
    const event = line.length > maxChars ? null : parseLine(line);
    if (event === null) out.dropped += 1;
    else out.events.push(event);
  }

  return {
    push(chunk) {
      const out: SplitResult = { events: [], dropped: 0 };
      buffer += chunk;
      for (;;) {
        const at = buffer.indexOf("\n");
        if (at < 0) break;
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        if (skipping) {
          skipping = false; // The rest of an over-long line ends here. Its drop was already counted.
          continue;
        }
        take(line, out);
      }
      if (!skipping && buffer.length > maxChars) {
        out.dropped += 1;
        skipping = true;
        buffer = "";
      } else if (skipping) buffer = "";
      return out;
    },
    flush() {
      const out: SplitResult = { events: [], dropped: 0 };
      if (!skipping) take(buffer, out);
      buffer = "";
      skipping = false;
      return out;
    },
  };
}
