import type { Metadata } from "next";
import { CheckupScreen } from "@/components/checkup/CheckupScreen";

export const metadata: Metadata = {
  title: "Dependency check-up | Séance",
  description: "Check the health of your project's dependencies: which are alive, finished, or dead.",
};

export default function CheckupPage() {
  return <CheckupScreen />;
}
