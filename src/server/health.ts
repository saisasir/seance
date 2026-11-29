import "server-only";
import type { ServerEnv } from "./env";
import { warnIfGitHubTokenMissing } from "./env";

/** GET /api/health. Says whether GitHub requests are authenticated, never what the token is. */
export function createHealthHandler(deps: { env: Pick<ServerEnv, "GITHUB_TOKEN" | "NODE_ENV">; log?: (m: string) => void }) {
  return (): Response => {
    warnIfGitHubTokenMissing(deps.env, deps.log);
    return Response.json({ ok: true, githubAuth: Boolean(deps.env.GITHUB_TOKEN) }, { headers: { "Cache-Control": "no-store" } });
  };
}
