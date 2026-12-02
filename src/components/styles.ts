/**
 * The highlighted pill used for every "Show more" style control: yellow in the light case file, orange at night.
 * It is plain classes so a native <summary> and a <button> can wear the same look.
 */
export const MORE_PILL =
  "inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-full border-2 border-ink bg-marker px-4 py-0.5 font-typewriter text-sm font-bold text-ink shadow-[2px_2px_0_var(--ink-shadow)] transition hover:brightness-105 focus-visible:outline-3 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden dark:border-[#ffb066] dark:bg-rust dark:text-paper-light dark:shadow-none";
