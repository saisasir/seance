const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DAYS_PER_YEAR = 365.25;

/** "2026-06-05" or "2026-06-05T12:00:00Z" becomes "June 5, 2026" (UTC). Anything else becomes "unknown". */
export function formatIsoDate(value: string | null | undefined): string {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value) : null;
  if (!match) return "unknown";
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  const real = check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  return real ? `${MONTHS[month - 1]} ${day}, ${year}` : "unknown";
}

export function yearOf(value: string | null | undefined): number | null {
  const match = value ? /^(\d{4})-\d{2}-\d{2}/.exec(value) : null;
  return match ? Number(match[1]) : null;
}

/** 1534 days becomes "4.2 years (1,534 days)". No commit date becomes "unknown". */
export function formatYearsSince(days: number | null): string {
  if (days === null || !Number.isFinite(days) || days < 0) return "unknown";
  const dayText = `${Math.round(days).toLocaleString("en-US")} ${Math.round(days) === 1 ? "day" : "days"}`;
  if (days < 365) return `Less than 1 year (${dayText})`;
  return `${(days / DAYS_PER_YEAR).toFixed(1)} years (${dayText})`;
}

export function formatPercent(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "unknown" : `${Math.round(value)}%`;
}

/** "2008 – 2026", or "2008 – unknown" when there is no commit. Used on the tombstone. */
export function tombstoneYears(createdAt: string, lastCommitDate: string | null): string {
  const born = yearOf(createdAt);
  const died = yearOf(lastCommitDate);
  return `${born ?? "unknown"} \u2013 ${died ?? "unknown"}`;
}

const SHORT_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** "Nov 22", for a small pill. "unknown" for a missing or invalid date, never a guess. */
export function formatShortDate(value: string | null | undefined): string {
  if (!value) return "unknown";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "unknown" : SHORT_DATE.format(date);
}