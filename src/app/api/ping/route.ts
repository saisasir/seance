// Minimal liveness check for uptime monitors and submission checks. It reads no config and calls nothing.
// /api/health also reports whether GitHub auth is configured; see .kiro/specs/status-and-hardening.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
