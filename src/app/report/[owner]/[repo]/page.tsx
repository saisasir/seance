import type { Metadata } from "next";
import { ReportScreen } from "@/components/ReportScreen";

type Props = { params: Promise<{ owner: string; repo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  return { title: `Autopsy: ${owner}/${repo} | Séance` };
}

export default async function ReportPage({ params }: Props) {
  const { owner, repo } = await params;
  return <ReportScreen owner={owner} repo={repo} />;
}
