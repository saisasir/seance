"use client";

import { useCallback, useEffect, useState } from "react";
import { formatRepoUrl, parseRepoUrl } from "@/lib/repoUrl";
import type { Report } from "@/lib/report";
import { DeathCertificate } from "./DeathCertificate";
import { ErrorScreen } from "./ErrorScreen";
import { LoadingScreen } from "./LoadingScreen";
import { fetchReport, type UiError } from "./reportApi";

type LoadState = { status: "loading" } | { status: "error"; error: UiError } | { status: "ready"; report: Report };

/** Loads the report for a repo and shows the loading screen, an error screen, or the certificate. */
export function ReportView({ owner, repo, onHome }: { owner: string; repo: string; onHome: () => void }) {
  const url = formatRepoUrl(owner, repo);
  // The same parser as the server. A bad address in the path never reaches the API.
  if (!parseRepoUrl(url).ok) return <ErrorScreen code="INVALID_URL" onRetry={onHome} onHome={onHome} />;
  return <ReportLoader url={url} onHome={onHome} />;
}

function ReportLoader({ url, onHome }: { url: string; onHome: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    void fetchReport(url, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { status: "ready", report: result.value } : { status: "error", error: result.error });
    });
    return () => controller.abort();
  }, [url, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  if (state.status === "loading") return <LoadingScreen />;
  if (state.status === "error") {
    return <ErrorScreen code={state.error.code} aiReason={state.error.aiReason} onRetry={retry} onHome={onHome} />;
  }
  return <DeathCertificate report={state.report} />;
}
