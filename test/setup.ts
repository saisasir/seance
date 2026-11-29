// Block real network calls. Tests must inject a fake fetch instead.
globalThis.fetch = (() => {
  throw new Error("Real network access is disabled in tests. Inject a fake fetch.");
}) as typeof fetch;
