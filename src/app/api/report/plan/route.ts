import { planHandler } from "@/server/instances";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return planHandler(request);
}
