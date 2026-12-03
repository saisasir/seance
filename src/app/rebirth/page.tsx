import type { Metadata } from "next";
import { RebirthScreen } from "@/components/rebirth/RebirthScreen";
import { REBIRTH_PAGE_DESCRIPTION, REBIRTH_PAGE_TITLE } from "@/lib/rebirthCopy";

export const metadata: Metadata = {
  title: REBIRTH_PAGE_TITLE,
  description: REBIRTH_PAGE_DESCRIPTION,
};

export default function RebirthPage() {
  return <RebirthScreen />;
}
