import { describe, expect, it } from "vitest";
import { AnthropicError } from "./anthropic";
import { createGeminiClient, GEMINI_BASE_URL } from "./gemini";
import type { FetchFn } from "./github";

const FAKE_KEY = "test-google-key-123456";
const REQUEST = { system: "You are a JSON API.", messages: [{ role: "user" as const, content: "Write the report." }] };
type Reply = () => Response | Promise<Response>;

/** A fake Google endpoint. Records every call, and never touches the network. */
function fake(...replies: Reply[]) {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const fetch: FetchFn = async (url, init) => {
    sent.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
    const next = replies[sent.length - 1];
    if (!next) throw new Error("unexpected extra call");
    return next();
  };
  return { fetch, sent };
}

const answer = (content: string | null, finish: string | null = "stop"): Reply => () =>
  Response.json({ choices: [{ message: { role: "assistant", content }, finish_reason: finish }] });
const httpError = (status: number, errorStatus?: string): Reply => () =>
  Response.json(
    { error: { code: status, message: "a message that must not be logged", ...(errorStatus ? { status: errorStatus } : {}) } },
    { status },
  );

const client = (f: FetchFn, apiKey: string | undefined = FAKE_KEY, timeoutMs?: number) =>
  createGeminiClient({ fetch: f, apiKey, model: "gemini-3.1-flash-lite", ...(timeoutMs !== undefined && { timeoutMs }) });

async function caught(p: Promise<unknown>): Promise<AnthropicError> {
  const e = await p.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(e instanceof AnthropicError)) throw new Error(`expected AnthropicError, got ${String(e)}`);
  return e;
}

describe("Gemini client, with a mocked Google endpoint", () => {
  it("returns the reply text when Google answers", async () => {
    const { fetch } = fake(answer('{"ok":true}'));
    expect(await client(fetch).complete(REQUEST)).toEqual({ text: '{"ok":true}', stopReason: "stop" });
  });

  it("sends an OpenAI-style request to Google, with the key only in the Authorization header", async () => {
    const { fetch, sent } = fake(answer("{}"));
    await client(fetch).complete(REQUEST);
    const [call] = sent;
    expect(call!.url).toBe(`${GEMINI_BASE_URL}/v1beta/openai/chat/completions`);
    expect(call!.headers.get("authorization")).toBe(`Bearer ${FAKE_KEY}`);
    expect(call!.body).toEqual({
      model: "gemini-3.1-flash-lite",
      messages: [
        { role: "system", content: REQUEST.system },
        { role: "user", content: "Write the report." },
      ],
      temperature: 0.3,
      max_tokens: 1200,
      response_format: { type: "json_object" },
    });
    expect(JSON.stringify(call!.body)).not.toContain(FAKE_KEY);
  });

  it("sends the max_tokens a request asks for, and 1200 when it asks for none (recovery plan)", async () => {
    const { fetch, sent } = fake(answer("{}"), answer("{}"));
    await client(fetch).complete({ ...REQUEST, maxTokens: 4000 });
    await client(fetch).complete(REQUEST);
    expect(sent.map((s) => s.body.max_tokens)).toEqual([4000, 1200]);
  });

  it("a request's own timeoutMs replaces the client's, both ways (recovery plan)", async () => {
    // Answers after 60 ms unless the request is aborted first.
    const slow: FetchFn = (_url, init) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(Response.json({ choices: [{ message: { role: "assistant", content: "{}" }, finish_reason: "stop" }] })), 60);
        init.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(init.signal?.reason);
        });
      });
    // The client's 10 ms would time out, but the request allows 5 seconds.
    expect((await client(slow, FAKE_KEY, 10).complete({ ...REQUEST, timeoutMs: 5000 })).text).toBe("{}");
    expect((await caught(client(slow, FAKE_KEY, 10).complete(REQUEST))).reason).toBe("timeout");
    expect((await caught(client(slow, FAKE_KEY, 5000).complete({ ...REQUEST, timeoutMs: 10 }))).reason).toBe("timeout");
  });
  it("maps a cut-off reply to max_tokens, so the generator adds its retry note", async () => {
    const { fetch } = fake(answer('{"causeOf', "length"));
    expect((await client(fetch).complete(REQUEST)).stopReason).toBe("max_tokens");
  });

  it("passes an empty reply through as empty text, which the generator rejects and retries", async () => {
    const { fetch } = fake(answer(null));
    expect(await client(fetch).complete(REQUEST)).toEqual({ text: "", stopReason: "stop" });
  });

  it("refuses a content-filtered reply", async () => {
    const { fetch } = fake(answer("", "content_filter"));
    expect((await caught(client(fetch).complete(REQUEST))).reason).toBe("refusal");
  });

  it("reports an HTTP error with the status word only, never the message", async () => {
    const { fetch } = fake(httpError(429, "RESOURCE_EXHAUSTED"));
    const e = await caught(client(fetch).complete(REQUEST));
    expect(e.reason).toBe("http");
    expect(e.status).toBe(429);
    expect(e.detail).toBe("RESOURCE_EXHAUSTED");
    expect(`${e.message} ${e.detail}`).not.toContain("must not be logged");
  });

  it("handles an error body that is not JSON", async () => {
    const { fetch } = fake(() => new Response("<html>Bad Gateway</html>", { status: 502 }));
    const e = await caught(client(fetch).complete(REQUEST));
    expect(e.reason).toBe("http");
    expect(e.status).toBe(502);
    expect(e.detail).toBeNull();
  });

  it("reports a missing key without calling Google", async () => {
    const { fetch, sent } = fake();
    const e = await caught(
      createGeminiClient({ fetch, apiKey: undefined, model: "gemini-3.1-flash-lite" }).complete(REQUEST),
    );
    expect(e.reason).toBe("missing_key");
    expect(sent).toHaveLength(0);
  });

  it("reports a network failure", async () => {
    const fetch: FetchFn = async () => {
      throw new TypeError("fetch failed");
    };
    expect((await caught(client(fetch).complete(REQUEST))).reason).toBe("network");
  });

  it("reports a timeout", async () => {
    const fetch: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    expect((await caught(client(fetch, FAKE_KEY, 10).complete(REQUEST))).reason).toBe("timeout");
  });

  it("rejects a reply with no choices as bad_response", async () => {
    const { fetch } = fake(() => Response.json({ choices: [] }));
    expect((await caught(client(fetch).complete(REQUEST))).reason).toBe("bad_response");
  });

  it("rejects a 200 body that is not JSON as bad_response", async () => {
    const { fetch } = fake(() => new Response("<html>", { status: 200 }));
    const e = await caught(client(fetch).complete(REQUEST));
    expect(e.reason).toBe("bad_response");
    expect(e.status).toBe(200);
  });
});
