import type { ReactNode } from "react";
/**
 * The small drawn icons beside headings. Plain SVG shapes that take the text color, so they follow the theme, need no
 * image file and draw the same on every device. They are decoration: the heading next to each one names the content,
 * so assistive technology skips them.
 */
export type IconName =
  | "skull" | "bolt" | "hourglass" | "search" | "chart" | "pulse" | "cloud" | "wrench" | "wand" | "fork" | "package"
  | "scroll" | "candle" | "clock" | "flask" | "door" | "dots" | "layers" | "archive" | "message" | "bars" | "ghost";
const SHAPES: Record<IconName, ReactNode> = {
  skull: (
    <>
      <path d="M12 3a8 8 0 0 0-8 8c0 2.5 1.2 4.4 3 5.6V20h10v-3.4c1.8-1.2 3-3.1 3-5.6a8 8 0 0 0-8-8z" />
      <circle cx="9" cy="11" r="1.6" />
      <circle cx="15" cy="11" r="1.6" />
      <path d="M10 20v-2M14 20v-2" />
    </>
  ),
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  hourglass: <path d="M6 2h12M6 22h12M7 2v4l5 6-5 6v4M17 2v4l-5 6 5 6v4" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  chart: (
    <>
      <path d="M3 4v16h18" />
      <path d="m7 8 4 4 3-2 5 7" />
    </>
  ),
  pulse: <path d="M3 12h4l2-5 4 10 2-5h6" />,
  cloud: <path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z" />,
  wrench: <path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z" />,
  wand: <path d="M5 19 17 7M15 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM5 5l.6 1.4L7 7l-1.4.6L5 9l-.6-1.4L3 7l1.4-.6z" />,
  fork: (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="18" cy="5" r="2" />
      <circle cx="12" cy="19" r="2" />
      <path d="M6 7v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7M12 12v5" />
    </>
  ),
  package: (
    <>
      <path d="M3 7l9-4 9 4v10l-9 4-9-4z" />
      <path d="m3 7 9 4 9-4M12 11v10" />
    </>
  ),
  scroll: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 12h7M9 16h7" />
    </>
  ),
  candle: (
    <>
      <path d="M12 2c1.5 2 2 3 0 5-2-2-1.5-3 0-5z" />
      <rect x="9" y="9" width="6" height="12" rx="1" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  flask: (
    <>
      <path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3" />
      <path d="M7.5 15h9" />
    </>
  ),
  door: (
    <>
      <path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18" />
      <circle cx="15" cy="12" r="1" />
    </>
  ),
  dots: (
    <>
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="4" width="18" height="5" rx="1" />
      <path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" />
    </>
  ),
  message: <path d="M4 5h16v11H9l-5 4z" />,
  bars: <path d="M4 20V10M10 20V4M16 20v-8M2 20h20" />,
  ghost: (
    <>
      <path d="M6 20V10a6 6 0 0 1 12 0v10l-3-2-3 2-3-2z" />
      <circle cx="10" cy="10" r="1" />
      <circle cx="14" cy="10" r="1" />
    </>
  ),
};
export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {SHAPES[name]}
    </svg>
  );
}
/** The round-cornered badge that holds an icon beside a heading. A quiet violet ring at night, ink in daylight. */
/** The symbol on each card, as an emoji so it keeps its own colors in both modes. Decoration only. */
const EMOJI: Record<IconName, string> = {
  skull: "\u{1F480}",
  bolt: "\u26A1",
  hourglass: "\u23F3",
  search: "\u{1F50D}",
  chart: "\u{1F4C9}",
  pulse: "\u{1FA7A}",
  cloud: "\u2601\uFE0F",
  wrench: "\u{1F527}",
  wand: "\u{1FA84}",
  fork: "\u{1F374}",
  package: "\u{1F4E6}",
  scroll: "\u{1F4DC}",
  candle: "\u{1F56F}\uFE0F",
  clock: "\u{1F570}\uFE0F",
  flask: "\u{1F9EA}",
  door: "\u{1F6AA}",
  dots: "\u2026",
  layers: "\u{1F4DA}",
  archive: "\u{1F5C4}\uFE0F",
  message: "\u{1F4AC}",
  bars: "\u{1F4CA}",
  ghost: "\u{1F47B}",
};
export function IconBadge({ name, large = false, tint }: { name: IconName; large?: boolean; tint?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-xl border-[3px] border-ink ${tint ?? "bg-paper-light"} leading-none text-ink shadow-[2px_2px_0_var(--ink-shadow)] dark:rounded-full dark:border dark:border-line-strong dark:bg-tab dark:shadow-none ${
        large ? "size-11 text-2xl" : "size-8 text-lg sm:size-9 sm:text-xl"
      }`}
    >
      {EMOJI[name]}
    </span>
  );
}