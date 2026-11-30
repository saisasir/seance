/**
 * The Halloween objects for dark mode: pumpkins, bats, a moon, and cobwebs. All decoration, so every one is hidden
 * from assistive technology, takes no clicks, and holds no text. The colors come from the theme tokens, and the
 * scenery shows only in dark mode (the `dark:` variant follows the data-theme switch, see globals.css).
 */

/** A pumpkin. With `face`, it is a jack-o-lantern whose carved eyes and mouth glow and flicker. */
export function Pumpkin({ face = false, className = "" }: { face?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 100 92" aria-hidden="true" focusable="false" className={className}>
      <path d="M47 20C46 11 50 5 58 2l3 6c-5 2-7 6-7 12z" className="fill-stem" />
      <ellipse cx="29" cy="56" rx="23" ry="31" className="fill-pumpkin-deep" />
      <ellipse cx="71" cy="56" rx="23" ry="31" className="fill-pumpkin-deep" />
      <ellipse cx="50" cy="56" rx="27" ry="33" className="fill-pumpkin" />
      <path d="M40 27C33 45 33 67 40 85M60 27C67 45 67 67 60 85" fill="none" strokeWidth="2.5" strokeLinecap="round" className="stroke-pumpkin-deep" />
      {face && (
        <g className="animate-flicker fill-moon">
          <path d="M28 46l10 4-9 9z" />
          <path d="M72 46l-10 4 9 9z" />
          <path d="M50 58l-5 9h10z" />
          <path d="M31 72l7 6 6-5 6 6 6-6 6 5 7-6c-3 12-12 17-19 17s-16-5-19-17z" />
        </g>
      )}
    </svg>
  );
}

/** A bat with open wings. */
export function Bat({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 40" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M40 9c-2 0-3 2-4 4-3-3-9-5-17-4 3 2 4 4 4 7-4-1-8 0-13 3 6 0 9 2 11 6 2-3 6-4 10-2 1 2 3 3 4 7l4-6 4 6c1-4 3-5 4-7 4-2 8-1 10 2 2-4 5-6 11-6-5-3-9-4-13-3 0-3 1-5 4-7-8-1-14 1-17 4-1-2-2-4-4-4z"
        className="fill-violet"
      />
      <path d="M36 12l-2-6 5 3h2l5-3-2 6z" className="fill-violet" />
    </svg>
  );
}

/** A full moon with a soft glow. */
export function Moon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className}>
      <circle cx="50" cy="50" r="46" className="fill-moon" />
      <circle cx="34" cy="38" r="9" className="fill-pumpkin-deep" opacity="0.28" />
      <circle cx="64" cy="58" r="12" className="fill-pumpkin-deep" opacity="0.22" />
      <circle cx="44" cy="72" r="5" className="fill-pumpkin-deep" opacity="0.25" />
    </svg>
  );
}

const SPOKE_ANGLES = [0, 22.5, 45, 67.5, 90] as const;
const WEB_RADII = [26, 50, 74] as const;

const point = (radius: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180;
  return [radius * Math.cos(radians), radius * Math.sin(radians)] as const;
};

/** The web path, built once: five spokes from the corner and three sagging rings between them. */
const WEB_PATH = [
  ...SPOKE_ANGLES.map((angle) => {
    const [x, y] = point(100, angle);
    return `M0 0L${x.toFixed(1)} ${y.toFixed(1)}`;
  }),
  ...WEB_RADII.map((radius) =>
    SPOKE_ANGLES.slice(1)
      .map((angle, i) => {
        const [x0, y0] = point(radius, SPOKE_ANGLES[i] as number);
        const [x1, y1] = point(radius, angle);
        const [cx, cy] = point(radius * 0.82, ((SPOKE_ANGLES[i] as number) + angle) / 2);
        return `M${x0.toFixed(1)} ${y0.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
      })
      .join(""),
  ),
].join("");

/** A cobweb for the top-left corner. Flip it with a `-scale-x-100` class for the top-right. */
export function Cobweb({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className}>
      <path d={WEB_PATH} fill="none" strokeWidth="1.2" strokeLinecap="round" className="stroke-line-strong" />
    </svg>
  );
}

/** A row of pumpkins in different sizes, for the hero and the foot of a report. Dark mode only. */
export function PumpkinPatch({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`hidden items-end gap-3 dark:flex ${className}`}>
      <Pumpkin face className="h-16 w-auto sm:h-24" />
      <Pumpkin className="h-10 w-auto sm:h-14" />
      <Pumpkin face className="h-12 w-auto sm:h-[4.5rem]" />
    </div>
  );
}

/**
 * The fixed layer behind the page in dark mode: cobwebs in the top corners, bats near the top, and on wide screens
 * a moon and two pumpkins in the side margins. It sits under the content (the content has its own z-index) and
 * ignores the pointer, so it never covers text or blocks a click.
 */
export function HalloweenScenery() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 hidden overflow-hidden dark:block">
      <Cobweb className="absolute left-0 top-0 size-28 opacity-70 sm:size-40" />
      <Cobweb className="absolute right-0 top-0 size-28 -scale-x-100 opacity-70 sm:size-40" />
      <Bat className="absolute left-[18%] top-6 w-12 animate-flap opacity-80 sm:w-16" />
      <Bat className="absolute right-[24%] top-16 w-9 animate-flap opacity-70 [animation-delay:-1.6s] sm:w-12" />
      <Bat className="absolute left-[58%] top-4 hidden w-8 animate-flap opacity-60 [animation-delay:-3s] md:block" />
      <Moon className="absolute right-[3%] top-[14%] hidden w-24 opacity-90 [filter:drop-shadow(0_0_28px_rgb(247_233_168/0.35))] xl:block" />
      <Pumpkin face className="absolute bottom-0 left-[1%] hidden h-28 w-auto translate-y-3 xl:block" />
      <Pumpkin className="absolute bottom-0 right-[1.5%] hidden h-24 w-auto translate-y-3 xl:block" />
    </div>
  );
}
