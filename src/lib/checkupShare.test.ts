import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeShare, encodeShare, MAX_HASH_CHARS, sharePath } from "./checkupShare";
import type { Ecosystem } from "./manifest/types";

// .kiro/specs/dependency-checkup, Requirement 4 and property P10.
const item = (name: string, installed: string | null = null, o: { eco?: Ecosystem; priv?: boolean } = {}) => ({
  ecosystem: o.eco ?? ("NPM" as const),
  name,
  installed,
  privateOrLocal: o.priv ?? false,
});

describe("share link", () => {
  it("round-trips names and exact versions", () => {
    const { hash, included, omitted } = encodeShare([item("left-pad", "1.3.0"), item("@scope/pkg"), item("flask", "2.0.1", { eco: "PYPI" })]);
    expect({ included, omitted }).toEqual({ included: 3, omitted: 0 });
    expect(decodeShare(`#${hash}`)).toEqual({
      ok: true,
      value: [
        { ecosystem: "NPM", name: "left-pad", version: "1.3.0" },
        { ecosystem: "NPM", name: "@scope/pkg", version: null },
        { ecosystem: "PYPI", name: "flask", version: "2.0.1" },
      ],
    });
  });
  it("leaves private and local packages out, and counts them as omitted", () => {
    const { hash, omitted } = encodeShare([item("a"), item("secret-internal", null, { priv: true })]);
    expect(omitted).toBe(1);
    expect(atob(hash.slice(2).replace(/-/g, "+").replace(/_/g, "/"))).not.toContain("secret-internal");
  });
  it("gives an empty hash when nothing can be shared", () => {
    expect(encodeShare([item("x", null, { priv: true })]).hash).toBe("");
    expect(sharePath("")).toBe("/checkup");
    expect(sharePath("c=abc")).toBe("/checkup#c=abc");
  });
  it("does not hold the file: only names and versions", () => {
    const { hash } = encodeShare([item("a", "1.0.0")]);
    expect(hash.length).toBeLessThan(60);
  });
  it("refuses an oversize hash, an empty one, and anything it cannot read", () => {
    expect(decodeShare("#" + "a".repeat(MAX_HASH_CHARS + 5))).toEqual({ ok: false, error: "TOO_LARGE" });
    expect(decodeShare("")).toEqual({ ok: false, error: "EMPTY" });
    expect(decodeShare("#")).toEqual({ ok: false, error: "EMPTY" });
    for (const bad of ["#x=1", "#c=%%%", "#c=bm90IGpzb24", "#c=" + btoa("[]"), "#c=" + btoa('[["N","../etc","1.0.0"]]'), "#c=" + btoa('[["N","a","<script>"]]'), "#c=" + btoa('[["X","a",null]]')]) {
      const r = decodeShare(bad);
      expect(r.ok, bad).toBe(false);
    }
  });
  it("refuses more than 150 entries", () => {
    const many = Array.from({ length: 151 }, (_, i) => ["N", `p${i}`, null]);
    expect(decodeShare("#c=" + btoa(JSON.stringify(many)).replace(/=+$/, "")).ok).toBe(false);
  });
  it("P10: decode(encode(list)) is the list without private entries", () => {
    const name = fc.stringMatching(/^[a-z][a-z0-9._-]{0,30}$/);
    const version = fc.option(fc.stringMatching(/^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$/), { nil: null });
    fc.assert(
      fc.property(
        fc.array(fc.record({ ecosystem: fc.constantFrom("NPM" as const, "PYPI" as const), name, installed: version, privateOrLocal: fc.boolean() }), { minLength: 1, maxLength: 60 }),
        (rows) => {
          const { hash } = encodeShare(rows);
          const keep = rows.filter((r) => !r.privateOrLocal);
          if (keep.length === 0) {
            expect(hash).toBe("");
            return;
          }
          const decoded = decodeShare(hash);
          expect(decoded.ok).toBe(true);
          if (!decoded.ok) return;
          const seen = new Set<string>();
          const expected = keep
            .filter((r) => (seen.has(`${r.ecosystem}${r.name}`) ? false : (seen.add(`${r.ecosystem}${r.name}`), true)))
            .map((r) => ({ ecosystem: r.ecosystem, name: r.name, version: r.installed }));
          expect(decoded.value).toEqual(expected);
        },
      ),
    );
  });
  it("never throws on any hash", () => {
    fc.assert(fc.property(fc.string({ maxLength: 500 }), (s) => void decodeShare(s)));
    fc.assert(fc.property(fc.base64String({ maxLength: 300 }), (s) => void decodeShare("#c=" + s)));
  });
});
