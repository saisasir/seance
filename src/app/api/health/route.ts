import { healthHandler } from "@/server/instances";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Response {
  return healthHandler();
}
