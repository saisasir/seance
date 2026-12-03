import { codeDeepHandler } from "@/server/instances";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return codeDeepHandler(request);
}
