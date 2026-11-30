/**
 * A small tombstone for the header of a dead report. Inline SVG, so it needs no image file.
 *
 * Colors come from the theme: the stone is `ink` (bone-white in dark mode) on the card, and the carving is
 * `paper-light`, the card color, so the engraving shows through. That pair is checked at 4.5:1 or better in both
 * modes by src/lib/palette.test.ts.
 *
 * The SVG holds no text. The repo name and the years sit right below it in the header, and the label below says
 * both for screen readers, who read the label and skip everything inside an image.
 *
 * Motion: the tombstone settles into place on arrival, only for people who have not asked for reduced motion
 * (`motion-safe:`). The global reduced-motion rule in globals.css also switches animations off.
 */
export function Tombstone({
  owner,
  repo,
  years,
  className = "",
}: {
  owner: string;
  repo: string;
  /** The same years line the header shows, for example "2012 – 2022". */
  years: string;
  className?: string;
}) {
  return (
    <svg
      data-testid="tombstone"
      role="img"
      aria-label={`Tombstone for ${owner}/${repo}, ${years}`}
      viewBox="0 0 120 140"
      focusable="false"
      className={`h-24 w-auto motion-safe:animate-settle sm:h-28 ${className}`}
    >
      {/* The ground and the plinth */}
      <rect x="4" y="134" width="112" height="4" rx="2" className="fill-ink" opacity="0.45" />
      <rect x="10" y="124" width="100" height="12" rx="2" className="fill-ink" />
      {/* The stone: straight sides, round top */}
      <path d="M20 126V54C20 29 38 12 60 12s40 17 40 42v72z" className="fill-ink" />
      {/* Carved cross */}
      <rect x="57" y="26" width="6" height="30" rx="1" className="fill-paper-light" />
      <rect x="47" y="34" width="26" height="6" rx="1" className="fill-paper-light" />
      {/* Carved lines where the name and the years would be */}
      <rect x="36" y="70" width="48" height="5" rx="2.5" className="fill-paper-light" />
      <rect x="42" y="84" width="36" height="4" rx="2" className="fill-paper-light" />
      <rect x="46" y="98" width="28" height="4" rx="2" className="fill-paper-light" />
      {/* A crack across the lower corner */}
      <path d="M100 112l-9-7 5-6-7-6" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-paper-light" />
    </svg>
  );
}
