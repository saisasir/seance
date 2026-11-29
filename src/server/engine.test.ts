import { describe, expect, it } from "vitest";
import { fakeGitHub } from "../../test/fakeGitHub";
import { validAutopsy } from "../../test/fixtures";
import { reportSchema } from "@/lib/report";
import { serverEnvSchema } from "./env";
import { createAiClient, createEngine } from "./engine";
import type { FetchFn } from "./github";

const FAKE_GOOGLE_KEY = "test-google-key-123456";
const FAKE_ANTHROPIC_KEY = "test-anthropic-key-123456";

const env = (overrides: Record<string, string> = {}) => serverEnvSchema.parse({ GOOGLE_API_KEY: FAKE_GOOGLE_KEY, ...overrides });

/** GitHub calls go to the fake GitHub. Every AI call gets the same canned answer, and its URL is recorded. */
function routedFetch(aiAnswer: unknown) {
  const aiUrls: string[] = [];
  const github = fakeGitHub();
  const fetch: FetchFn = async (url, init) => {
    if (new URL(url).host === "api.github.com") return github.fetch(url, init);
    aiUrls.push(url);
    return Response.json(aiAnswer);
  };
  return { fetch, aiUrls };
}

const geminiAnswer = (content: string) => ({ choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] });
const request = { system: "s", messages: [{ role: "user" as const, content: "u" }] };

describe("choosing the AI provider", () => {
  it("uses Google's free tier by default", async () => {
    const { fetch, aiUrls } = routedFetch(geminiAnswer("{}"));
    await createAiClient(env(), fetch).complete(request);
    expect(aiUrls).toEqual(["https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"]);
  });

  it("uses Anthropic only when AI_PROVIDER says so", async () => {
    const { fetch, aiUrls } = routedFetch({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn" });
    const anthropicEnv = env({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: FAKE_ANTHROPIC_KEY });
    await createAiClient(anthropicEnv, fetch).complete(request);
    expect(aiUrls).toEqual(["https://api.anthropic.com/v1/messages"]);
  });

  it("rejects an unknown provider at startup", () => {
    expect(() => serverEnvSchema.parse({ AI_PROVIDER: "groq" })).toThrow(/AI_PROVIDER must be google or anthropic/);
  });

  it("defaults the Google model to the free-tier model", () => {
    expect(serverEnvSchema.parse({}).GOOGLE_MODEL).toBe("gemini-3.1-flash-lite");
    expect(serverEnvSchema.parse({ GOOGLE_MODEL: "gemini-4-hydrogen" }).GOOGLE_MODEL).toBe("gemini-4-hydrogen");
  });
});

describe("the whole autopsy path, with a canned Gemini answer", () => {
  it("returns a valid report and calls Google once", async () => {
    const { fetch, aiUrls } = routedFetch(geminiAnswer(JSON.stringify(validAutopsy())));
    const engine = createEngine({ env: env(), fetch });
    const result = await engine.autopsy.getAutopsy("https://github.com/acme/widget");

    expect(result.ok).toBe(true);
    if (result.ok) expect(reportSchema.safeParse(result.value).success).toBe(true);
    expect(aiUrls).toHaveLength(1);
  });

  // Was: "fails with AI_FAILED". signal-depth Requirement 5.3: the numbers still show, with reason KEY_MISSING.
  it("shows the vital signs with reason KEY_MISSING, and makes no AI call, when no Google key is set", async () => {
    const { fetch, aiUrls } = routedFetch(geminiAnswer("{}"));
    const engine = createEngine({ env: serverEnvSchema.parse({}), fetch });
    const result = await engine.autopsy.getAutopsy("https://github.com/acme/widget");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.aiAvailable).toBe(false);
      expect(result.value.aiFailure).toEqual({ reason: "KEY_MISSING" });
      expect(result.value.autopsy).toBeNull();
    }
    expect(aiUrls).toHaveLength(0);
  });
});
