// Shared by the recovery plan checks and the Markdown export, so the two cannot drift apart.
// Every pattern is at worst quadratic in the text length, and the callers cap their input at a few hundred characters.

export const LINK_REMOVED = "[link removed]";

/** Top-level domains that are cut from plain text. A short list: it must not hit file names such as install.sh. */
const TLDS = "com|net|org|io|dev|app|xyz|ru|cn|info|biz|top|site|online|cloud|link|click|ly|tk";

// "\b" is not enough in front of a scheme or "www.": "_" counts as a word character, so "_www.evil.pl" would slip by.
// A scheme or "www." counts unless it directly follows a letter or digit.
const NOT_AFTER_ALNUM = "(?<![a-z0-9])";
const WEB_SCHEME = new RegExp(`${NOT_AFTER_ALNUM}(?:https?|ftp):\\/\\/\\S*`, "gi");
const OTHER_SCHEME = new RegExp(`${NOT_AFTER_ALNUM}(?:file|javascript|data|vbscript|mailto|tel|sms):\\S+`, "gi");
const WWW = new RegExp(`${NOT_AFTER_ALNUM}www\\.\\S*`, "gi");
const PROTOCOL_RELATIVE = /\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\S*/gi;
const HOST = new RegExp(`\\b[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${TLDS})\\b\\S*`, "gi");

/**
 * Removes anything a reader or a Markdown renderer could follow as a link: web addresses, other URL schemes
 * (javascript:, data:, mailto:), protocol-relative addresses, and bare host names such as "evil.com/x".
 * Real links are built by code from validated GitHub names, never from text.
 */
export function stripLinks(text: string): string {
  return text
    .replace(WEB_SCHEME, LINK_REMOVED)
    .replace(OTHER_SCHEME, LINK_REMOVED)
    .replace(WWW, LINK_REMOVED)
    .replace(PROTOCOL_RELATIVE, LINK_REMOVED)
    .replace(HOST, LINK_REMOVED);
}

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const MONTH_DAY_YEAR = new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, "gi");
const DAY_MONTH_YEAR = new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?,?\\s+\\d{4}\\b`, "gi");
const MONTH_YEAR = new RegExp(`\\b${MONTH}\\.?,?\\s+\\d{4}\\b`, "gi");
// Year first, with / . or - between the parts, and one or two digits for month and day. Allowed dates are kept.
const YEAR_FIRST = /\b\d{4}[/.-]\d{1,2}[/.-]\d{1,2}\b/g;
// Day or month first. A four-digit year may follow / - or . ; a two-digit year only follows /, so "1.2.34" stays a version.
const DAY_FIRST_LONG = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b/g;
const DAY_FIRST_SHORT = /\b\d{1,2}\/\d{1,2}\/\d{2}\b/g;
const COMPACT = /\b(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\b/g;
// An ISO date glued to other characters ("x2019-04-01y"), which "\b" would not see.
const ISO_DATE = /(\d{4}-\d{2}-\d{2})/g;

/**
 * Dates the evidence does not contain become "unknown". Only YYYY-MM-DD dates can match the evidence, so every
 * other written form (March 3, 2021 / 3 March 2021 / March 2021 / 2021/03/05 / 2021-3-5 / 03-05-2021 / 3/5/21 /
 * 20210305) is replaced.
 */
export function neutralizeDates(text: string, allowed: ReadonlySet<string>): string {
  const keep = (m: string) => (allowed.has(m) ? m : "unknown");
  return text
    .replace(MONTH_DAY_YEAR, "unknown")
    .replace(DAY_MONTH_YEAR, "unknown")
    .replace(MONTH_YEAR, "unknown")
    .replace(ISO_DATE, keep)
    .replace(YEAR_FIRST, keep)
    .replace(DAY_FIRST_LONG, "unknown")
    .replace(DAY_FIRST_SHORT, "unknown")
    .replace(COMPACT, "unknown");
}

/**
 * A reference to one or more pull requests: "#12", "PR-12", "PR 12", "PR12", "PR: 12", "PRs 12", "pull request 12",
 * "pull-request #12", "pull/12", "pulls/12", and lists such as "PRs 12, 13 and #14". Case does not matter. Capture
 * group 1 holds the whole list of numbers; read it with pullNumbersIn.
 */
export const PULL_REF = /(?:#|\bPRs?[\s:-]*#?|\bpull[\s-]+requests?[\s:-]*#?|\bpulls?\/)(\d+(?:\s*(?:,|and|&)\s*#?\d+)*)/gi;

/** Every pull request number a text refers to, in order. */
export function pullNumbersIn(text: string): number[] {
  return [...text.matchAll(PULL_REF)].flatMap((m) => (m[1] ?? "").match(/\d+/g) ?? []).map(Number);
}
