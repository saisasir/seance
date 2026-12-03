import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const LIB = join(process.cwd(), "src", "lib");
const libFiles = readdirSync(LIB).filter((f) => f.startsWith("codeStudy") && f.endsWith(".ts") && !f.endsWith(".test.ts"));

describe("the code study library is pure (task 36)", () => {
  it("finds the library files", () => {
    expect(libFiles.length).toBeGreaterThan(3);
  });

  it.each(libFiles)("%s imports nothing from the server and calls no fetch", (file) => {
    const text = readFileSync(join(LIB, file), "utf8");
    expect(text).not.toMatch(/from ["']@\/server/);
    expect(text).not.toMatch(/\bfetch\(/);
  });
});