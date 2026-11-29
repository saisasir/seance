"use client";

import { useRouter } from "next/navigation";
import { ReportView } from "./ReportView";

export function ReportScreen({ owner, repo }: { owner: string; repo: string }) {
  const router = useRouter();
  return <ReportView owner={owner} repo={repo} onHome={() => router.push("/")} />;
}
