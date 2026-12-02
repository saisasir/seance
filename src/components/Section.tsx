"use client";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SECTION_IDS, SHOW_LESS, SHOW_MORE, type SectionId } from "@/lib/copy";
import type { RepoStatus } from "@/lib/status";
import { GhostGuide } from "./GhostGuide";
import { IconBadge, type IconName } from "./Icon";
import { MORE_PILL } from "./styles";
import { usePhone } from "./usePhone";
/**
 * A jump button asks a card to open, because on a phone the card may be folded. The number changes on every click, so
 * a second click on the same button opens the card again after the reader folded it.
 */
export const OpenRequestContext = createContext<{ headingId: string | null; n: number }>({ headingId: null, n: 0 });
/**
 * A card that chooses its own short version (`own`) tells the card around it how many things it is holding back, and
 * asks whether it is open wide. With no card around it (a test, for example) it is always "wide", so it shows everything.
 */
export const CardMoreContext = createContext<{ wide: boolean; register: (hidden: number | null) => void } | null>(null);
/** Returns true when the whole content should show. Pass the number of things held back, or null when nothing is. */
export function useCardMore(hidden: number | null): boolean {
  const ctx = useContext(CardMoreContext);
  const register = ctx?.register;
  useEffect(() => {
    register?.(hidden);
    return () => register?.(null);
  }, [register, hidden]);
  return ctx?.wide ?? true;
}
/**
 * Only one card is open wide at a time. The report keeps the id of the open one here, so opening a card closes the
 * other. With no report around it (a unit test), each card keeps its own open state.
 */
export const OpenCardContext = createContext<{ openId: string | null; setOpenId: (id: string | null) => void } | null>(null);
function useOneOpenAtATime(): { wide: boolean; setWide: (next: boolean | ((open: boolean) => boolean)) => void } {
  const id = useId();
  const group = useContext(OpenCardContext);
  const [local, setLocal] = useState(false);
  const wide = group ? group.openId === id : local;
  const setWide = useCallback(
    (next: boolean | ((open: boolean) => boolean)) => {
      const value = typeof next === "function" ? next(wide) : next;
      if (!group) setLocal(value);
      else if (value) group.setOpenId(id);
      else if (group.openId === id) group.setOpenId(null);
    },
    [group, id, wide],
  );
  return { wide, setWide };
}
/** The icon beside each heading. Each one says something about the card, in the Halloween spirit. */
const SECTION_ICONS: Record<SectionId, IconName> = {
  header: "ghost",
  score: "bolt",
  cause: "skull",
  signals: "search",
  timeline: "chart",
  vitals: "pulse",
  purpose: "cloud",
  broke: "wrench",
  steps: "wand",
  forks: "fork",
  community: "candle",
  ecosystem: "package",
  plan: "scroll",
  alternatives: "door",
  evidence: "scroll",
};
/** Pastel fills for a card in the light case file. At night every card is the same dark violet. */
const TONES = {
  yellow: "bg-[#ffe45c] dark:bg-paper-light",
  lavender: "bg-[#d9c9f5] dark:bg-paper-light",
  mint: "bg-[#bfe8c8] dark:bg-paper-light",
} as const;
/** Pastel fills for the icon badges in the light case file. At night every badge is the same violet. */
const ICON_TINTS = ["bg-[#bfe3e4]", "bg-[#ffe45c]", "bg-[#d9c9f5]", "bg-[#bfe8c8]", "bg-[#ffc7b0]"] as const;
/** An open card takes the whole row, so the column spans it had in the closed state (md:col-span-2, xl:col-span-1) must go. */
function withoutColumnSpans(className: string): string {
  return className
    .split(" ")
    .filter((c) => !c.includes("col-span"))
    .join(" ");
}
/** An `expandable` card shows this much of its content, about eight lines, and offers "Show more" for the rest. */
export const PREVIEW_HEIGHT_PX = 224;
/**
 * A report section: a heading, the ghost guide's note, then the content. Featured sections get a rust frame.
 * - A `collapsible` section folds into a bar on a phone and opens with a tap. On a larger screen it is always open.
 * - An `expandable` section shows a preview when its content is long. "Show more" opens the card across the whole
 *   row of the grid, and "Show less" puts it back. On a phone the fold above does this job, so it does nothing there.
 */
export function Section({
  id,
  title,
  status = "dead",
  className = "",
  compact = false,
  collapsible = false,
  expandable = false,
  own = false,
  previewHeight = PREVIEW_HEIGHT_PX,
  tone,
  children,
}: {
  id: SectionId;
  title: string;
  status?: RepoStatus;
  /** Extra classes, for a section that sits in a grid. */
  className?: string;
  /** For a card in a grid: a smaller heading, less padding and a smaller ghost guide. */
  compact?: boolean;
  /** Folds into a bar on a phone. The server renders it open, so nothing is hidden without JavaScript. */
  collapsible?: boolean;
  /** Shows a preview of long content and a "Show more" button. The server renders it all, so nothing is hidden without JavaScript. */
  expandable?: boolean;
  /** The content picks its own short version with useCardMore, and this card offers "Show more (n)" when it holds some back. */
  own?: boolean;
  /** How tall the preview of an expandable card is, in pixels. A short tile in the hero uses less than a card in a row. */
  previewHeight?: number;
  /** A pastel fill for the card in the light case file. At night every card is the same dark violet. */
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  const headingId = `section-${id}`;
  const bodyId = useId();
  const phone = usePhone();
  const request = useContext(OpenRequestContext);
  const [userOpen, setUserOpen] = useState(false);
  const foldable = collapsible && phone;
  const folded = foldable && !userOpen;
  const previewable = expandable && !phone;
  const contentRef = useRef<HTMLDivElement>(null);
  const [tooLong, setTooLong] = useState(false);
  const { wide, setWide } = useOneOpenAtATime();
  const [held, setHeld] = useState<number | null>(null);
  const holding = own && held !== null;
  const context = useMemo(() => ({ wide: own ? wide : true, register: setHeld }), [own, wide]);
  useEffect(() => {
    if (request.headingId === headingId) {
      setUserOpen(true);
    }
  }, [request, headingId]);
  // Measure the content as it naturally is. It is measured only while the card is narrow, because a wide card is
  // shorter and would read as "not long" and take the button away from a reader who just opened it.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!previewable || !el || wide) return;
    const measure = () => setTooLong(el.scrollHeight > previewHeight + 8);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    // Text that types itself in, or content that loads later, changes the content without changing its box once it is cut.
    const changes = typeof MutationObserver === "undefined" ? null : new MutationObserver(measure);
    changes?.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      resize.disconnect();
      changes?.disconnect();
    };
  }, [previewable, wide, previewHeight]);
  const clamped = previewable && tooLong && !wide;
  const canOpen = (previewable && tooLong) || holding;
  const openWide = canOpen && wide;
  const featured = id === "cause" || id === "score" || id === "steps";
  const titleNode = title;
  return (
    <section
      aria-labelledby={headingId}
      data-section={id}
      data-emphasis={featured ? "featured" : "standard"}
      data-folded={folded ? "true" : undefined}
      data-wide={openWide ? "true" : undefined}
      className={`scroll-mt-40 min-w-0 overflow-hidden rounded-[1.25rem] border-[length:var(--frame-width)] ${tone ? TONES[tone] : "bg-paper-light"} shadow-card ${
        compact ? "p-4" : "p-5 sm:p-6"
      } ${featured ? "border-rust" : "border-ink dark:border-line-strong"} ${openWide ? `${withoutColumnSpans(className)} col-span-full` : className}`}
    >
      <div className={`flex items-center gap-3 ${folded ? "" : "border-b-[3px] border-dashed border-line pb-2.5 dark:border-b dark:border-dotted dark:border-line-strong"}`}>
        <IconBadge name={SECTION_ICONS[id]} tint={ICON_TINTS[SECTION_IDS.indexOf(id) % ICON_TINTS.length]} />
        <h2 id={headingId} className={`min-w-0 flex-1 font-typewriter font-bold text-ink ${compact ? "text-xl" : "text-2xl sm:text-[1.7rem]"}`}>
          {foldable ? (
            <button
              type="button"
              aria-expanded={!folded}
              aria-controls={bodyId}
              onClick={() => setUserOpen((open) => !open)}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2"
            >
              <span className="min-w-0">{titleNode}</span>
              <span aria-hidden="true" className="shrink-0 text-base text-ink-soft">
                {folded ? "\u25be" : "\u25b4"}
              </span>
            </button>
          ) : (
            titleNode
          )}
        </h2>
      </div>
      <div id={bodyId} hidden={folded}>
        <div className={compact ? "mt-3" : "mt-4"}>
          <GhostGuide section={id} status={status} compact={compact} />
        </div>
        <div className={`relative ${compact ? "mt-4" : "mt-5"}`}>
          {/* Cut-off content is switched off (inert), so a keyboard never lands on a link you cannot see. */}
          <div
            ref={contentRef}
            inert={clamped}
            data-preview={clamped ? "true" : undefined}
            style={clamped ? { maxHeight: previewHeight } : undefined}
            className={clamped ? "overflow-hidden" : undefined}
          >
            <CardMoreContext.Provider value={context}>{children}</CardMoreContext.Provider>
          </div>
          {clamped && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-paper-light to-transparent"
            />
          )}
        </div>
        {canOpen && (
          <button
            type="button"
            aria-expanded={wide}
            aria-controls={bodyId}
            onClick={() => setWide((w) => !w)}
            className={`mt-3 ${MORE_PILL}`}
          >
            {wide ? SHOW_LESS : held ? `${SHOW_MORE} (${held})` : SHOW_MORE}
            <span aria-hidden="true">{wide ? "\u25c2" : "\u25b8"}</span>
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * The frame for a box that is not a report section (the timeline and the simulator) but still holds some of its content
 * back. It gives its content the same "Show more (n)" control. When it opens, `wideClassName` replaces `className`, so
 * the box can take the whole row.
 */
export function MoreFrame({
  testId,
  className = "",
  wideClassName = "",
  children,
}: {
  testId: string;
  className?: string;
  wideClassName?: string;
  children: ReactNode;
}) {
  const { wide, setWide } = useOneOpenAtATime();
  const [held, setHeld] = useState<number | null>(null);
  const context = useMemo(() => ({ wide, register: setHeld }), [wide]);
  return (
    <div
      data-testid={testId}
      data-wide={wide && held !== null ? "true" : undefined}
      className={`min-w-0 space-y-4 rounded-[1.25rem] border-[length:var(--frame-width)] border-ink bg-paper-light p-4 shadow-card dark:border-line-strong sm:p-5 ${
        wide && held !== null ? wideClassName : className
      }`}
    >
      <CardMoreContext.Provider value={context}>{children}</CardMoreContext.Provider>
      {held !== null && (
        <button type="button" aria-expanded={wide} onClick={() => setWide((w) => !w)} className={MORE_PILL}>
          {wide ? SHOW_LESS : held ? `${SHOW_MORE} (${held})` : SHOW_MORE}
          <span aria-hidden="true">{wide ? "\u25c2" : "\u25b8"}</span>
        </button>
      )}
    </div>
  );
}