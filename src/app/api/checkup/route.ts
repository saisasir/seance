import { checkupHandler } from "@/server/instances";

export const runtime = "nodejs";
/** The scan stops starting new work after 45 seconds, and the route may run for 60. */
export const maxDuration = 60;

export function POST(request: Request): Promise<Response> {
  return checkupHandler(request);
}
