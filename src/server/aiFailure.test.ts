import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { vitalsFixture } from "../../test/fixtures";
import { AI_FAILURE_REASONS, EngineError, messageFor } from "@/lib/errors";
import { aiFailureReason } from "./aiFailure";
import { AnthropicError, createAnthropicClient, type AnthropicFailure } from "./anthropic";
import { createAutopsyGenerator } from "./autopsyService";
import { createGeminiClient } from "./gemini";
import type { FetchFn } from "./github";

const SECRET = "sk-ant-secret-test-string-0000";

describe("aiFailureReason", () => {
  it.each<[string, AnthropicError, string]>([
    ["missing key", new AnthropicError("missing_key"), "KEY_MISSING"],
    ["401", new AnthropicError("http", 401, "authentication_error"), "KEY_MISSING"],
    ["403", new AnthropicError("http", 403, "PERMISSION_DENIED"), "KEY_MISSING"],
    ["429", new AnthropicError("http", 429, "RESOURCE_EXHAUSTED"), "QUOTA"],
    ["429 that mentions billing", new AnthropicError("http", 429, "RESOURCE_EXHAUSTED", { billing: true }), "QUOTA"],
    ["503", new AnthropicError("http", 503), "QUOTA"],
    ["529 overloaded", new AnthropicError("http", 529, "overloaded_error"), "QUOTA"],
    ["402", new AnthropicError("http", 402), "BILLING"],
    ["400 about the credit balance", new AnthropicError("http", 400, "invalid_request_error", { billing: true }), "BILLING"],
    ["403 about billing", new AnthropicError("http", 403, "PERMISSION_DENIED", { billing: true }), "BILLING"],
    ["timeout", new AnthropicError("timeout"), "TIMEOUT"],
    ["network", new AnthropicError("network"), "TIMEOUT"],
    ["refusal", new AnthropicError("refusal", 200), "REFUSED"],
    ["bad response", new AnthropicError("bad_response", 200), "BAD_ANSWER"],
    ["500", new AnthropicError("http", 500, "api_error"), "BAD_ANSWER"],
    ["404 unknown model", new AnthropicError("http", 404, "not_found_error"), "BAD_ANSWER"],
  ])("%s -> %s", (_name, e, reason) => {
    expect(aiFailureReason(e)).toBe(reason);
  });
});

describe("each reason has its own message that says what to do", () => {
  it.each([
    ["KEY_MISSING", "site owner must add the key"],
    ["QUOTA", "Wait a few minutes"],
    ["BILLING", "site owner must check the billing"],
    ["TIMEOUT", "Try again"],
    ["BAD_ANSWER", "pick another repository"],
    ["REFUSED", "pick another repository"],
  ] as const)("%s", (reason, nextStep) => {
    const e = new EngineError("AI_FAILED", undefined, { aiReason: reason });
    expect(e.message).toBe(messageFor("AI_FAILED", undefined, reason));
    expect(e.message).toContain(nextStep);
    expect(e.toJSON()).toEqual({ error: { code: "AI_FAILED", message: e.message, reason } });
  });

  it("keeps the reason off every other error code", () => {
    expect(new EngineError("UPSTREAM_ERROR", undefined, { aiReason: "QUOTA" }).toJSON()).toEqual({
      error: { code: "UPSTREAM_ERROR", message: messageFor("UPSTREAM_ERROR") },
    });
  });
});

describe("P11: the mapping is total and never leaks provider text", () => {
  const failures: AnthropicFailure[] = ["missing_key", "network", "timeout", "http", "bad_response", "refusal", "daily_limit"];
  const anyError = fc
    .record({
      reason: fc.constantFrom(...failures),
      status: fc.option(fc.integer({ min: 100, max: 599 }), { nil: null }),
      detail: fc.option(fc.oneof(fc.string({ maxLength: 40 }), fc.constant(SECRET)), { nil: null }),
      billing: fc.boolean(),
    })
    .map(({ reason, status, detail, billing }) => new AnthropicError(reason, status, detail, { billing }));

  it("maps any provider error to exactly one reason, and the reason never contains the secret", () => {
    fc.assert(
      fc.property(anyError, (e) => {
        const reason = aiFailureReason(e);
        expect(AI_FAILURE_REASONS.filter((r) => r === reason)).toHaveLength(1);
        const json = JSON.stringify(new EngineError("AI_FAILED", undefined, { aiReason: reason }).toJSON());
        expect(json).not.toContain(SECRET);
      }),
    );
  });

  // The whole path: a provider error body that carries the secret in its message, through each real client and
  // the generator. Neither the result, nor its JSON, nor any log line contains the secret.
  const errorBody = fc.record({
    status: fc.constantFrom(400, 401, 402, 403, 404, 429, 500, 503, 529),
    message: fc.constantFrom(`Your credit balance is too low. ${SECRET}`, `quota ${SECRET}`, SECRET, `billing ${SECRET} details`),
  });

  it("holds for the Anthropic and Google clients, end to end", async () => {
    await fc.assert(
      fc.asyncProperty(errorBody, fc.constantFrom("anthropic", "google"), async ({ status, message }, provider) => {
        const fetch: FetchFn = async () =>
          Response.json(
            provider === "anthropic" ? { type: "error", error: { type: "some_error", message } } : { error: { code: status, message, status: "SOME_STATUS" } },
            { status },
          );
        const client =
          provider === "anthropic"
            ? createAnthropicClient({ fetch, apiKey: "test-key", model: "claude-haiku-5-5" })
            : createGeminiClient({ fetch, apiKey: "test-key", model: "gemini-3.1-flash-lite" });
        const log = vi.fn<(m: string) => void>();
        const result = await createAutopsyGenerator({ client, log }).generate(vitalsFixture());

        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(AI_FAILURE_REASONS).toContain(result.error.aiReason);
        const everything = [result.error.message, JSON.stringify(result.error.toJSON()), ...log.mock.calls.flat()].join("\n");
        expect(everything).not.toContain(SECRET);
        expect(everything).not.toContain("credit balance");
      }),
      { numRuns: 60 },
    );
  });
});
