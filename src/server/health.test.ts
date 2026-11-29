import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetTokenWarningForTests, serverEnvSchema, warnIfGitHubTokenMissing } from "./env";
import { createHealthHandler } from "./health";

const TOKEN = "ghp_should_never_be_logged_1234567890";

describe("GET /api/health", () => {
  beforeEach(() => resetTokenWarningForTests());

  it("reports GitHub auth without revealing the token", async () => {
    const res = createHealthHandler({ env: { GITHUB_TOKEN: TOKEN, NODE_ENV: "production" } })();
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: true, githubAuth: true });
    expect(text).not.toContain(TOKEN);
  });

  it("reports githubAuth false and warns once per instance in production when the token is missing", async () => {
    const log = vi.fn();
    const health = createHealthHandler({ env: { GITHUB_TOKEN: undefined, NODE_ENV: "production" }, log });
    expect(await health().json()).toEqual({ ok: true, githubAuth: false });
    await health().json();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain("GITHUB_TOKEN is not set");
  });

  it("does not warn outside production", () => {
    const log = vi.fn();
    createHealthHandler({ env: { GITHUB_TOKEN: undefined, NODE_ENV: "development" }, log })();
    warnIfGitHubTokenMissing({ GITHUB_TOKEN: undefined, NODE_ENV: "test" }, log);
    expect(log).not.toHaveBeenCalled();
  });

  it("never logs the token value", () => {
    const log = vi.fn();
    warnIfGitHubTokenMissing({ GITHUB_TOKEN: TOKEN, NODE_ENV: "production" }, log);
    expect(log).not.toHaveBeenCalled();
  });
});

describe("DAILY_AI_LIMIT", () => {
  const parse = (value: string | undefined) => serverEnvSchema.parse({ DAILY_AI_LIMIT: value }).DAILY_AI_LIMIT;

  it.each([
    [undefined, 200],
    ["", 200],
    ["  ", 200],
    ["50", 50],
    ["0", 0],
  ])("%j -> %s", (value, expected) => {
    expect(parse(value)).toBe(expected);
  });

  it.each(["abc", "-1", "1.5", "1e3", "200 calls"])("rejects %j at startup", (value) => {
    expect(() => parse(value)).toThrow(/DAILY_AI_LIMIT must be a whole number/);
  });
});
