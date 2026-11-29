import { describe, expect, it } from "vitest";
import { formatIsoDate, formatPercent, formatYearsSince, tombstoneYears, yearOf } from "./format";

describe("formatIsoDate", () => {
  it.each([
    ["2026-06-05", "June 5, 2026"],
    ["2026-06-05T23:59:59Z", "June 5, 2026"],
    ["2026-06-05T00:00:00.000Z", "June 5, 2026"],
    ["2024-02-29", "February 29, 2024"],
    ["2008-10-20T06:29:03Z", "October 20, 2008"],
    ["1999-12-31", "December 31, 1999"],
  ])("%s -> %s", (input, expected) => {
    expect(formatIsoDate(input)).toBe(expected);
  });

  it.each([null, undefined, "", "unknown", "yesterday", "2023-02-29", "2024-13-01", "2024-00-10", "06/05/2026", "2026-6-5"])(
    "%j -> unknown",
    (input) => {
      expect(formatIsoDate(input)).toBe("unknown");
    },
  );
});

describe("formatYearsSince", () => {
  it.each([
    [null, "unknown"],
    [-1, "unknown"],
    [Number.NaN, "unknown"],
    [0, "Less than 1 year (0 days)"],
    [1, "Less than 1 year (1 day)"],
    [364, "Less than 1 year (364 days)"],
    [365, "1.0 years (365 days)"],
    [1534, "4.2 years (1,534 days)"],
    [3650, "10.0 years (3,650 days)"],
  ])("%s -> %s", (days, expected) => {
    expect(formatYearsSince(days)).toBe(expected);
  });
});

describe("formatPercent", () => {
  it.each([
    [null, "unknown"],
    [0, "0%"],
    [25, "25%"],
    [46.153, "46%"],
    [100, "100%"],
  ])("%s -> %s", (value, expected) => {
    expect(formatPercent(value)).toBe(expected);
  });
});

describe("tombstone years", () => {
  it("shows the creation year and the last commit year", () => {
    expect(tombstoneYears("2012-01-20T18:18:21Z", "2023-01-03T10:49:48Z")).toBe("2012 – 2023");
  });

  it("says unknown when there is no commit, not the creation year again", () => {
    expect(tombstoneYears("2012-01-20T18:18:21Z", null)).toBe("2012 – unknown");
  });

  it("reads years", () => {
    expect(yearOf("2026-06-05T00:00:00Z")).toBe(2026);
    expect(yearOf(null)).toBeNull();
    expect(yearOf("nope")).toBeNull();
  });
});
