import { ecosystemHandler } from "@/server/instances";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return ecosystemHandler(request);
}
