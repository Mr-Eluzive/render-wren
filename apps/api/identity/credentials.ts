import type { Pool } from "pg";
import { AccessError, mutate, record, requireMaintainer } from "../../../packages/db/identity/index.ts";
import { digest, newSecret } from "./secrets.ts";

type Token = { id: string; name: string; expiresAt: Date };
type Change =
  | { kind: "create"; name: string; project: string | null }
  | { kind: "rotate"; id: string; project: string }
  | { kind: "revoke"; id: string; project: string | null };

function bearerDigest(header: string | undefined) {
  const match = /^Bearer ([\w-]{43})$/i.exec(header ?? "");
  if (!match) throw new AccessError(401, "UNAUTHORIZED");
  return digest(match[1]);
}

export async function ciCredential(pool: Pool, header: string | undefined) {
  const { rows: [credential] } = await pool.query<{ projectId: string; tokenId: string }>(
    `SELECT project_id AS "projectId", id AS "tokenId" FROM credentials
     WHERE secret_hash = $1 AND project_id IS NOT NULL AND expires_at > now()`,
    [bearerDigest(header)],
  );
  if (!credential) throw new AccessError(401, "UNAUTHORIZED");
  return credential;
}

export async function personalActor(pool: Pool, header: string) {
  const { rows: [actor] } = await pool.query<{ id: string }>(
    `SELECT u.id FROM credentials c JOIN users u ON u.id = c.user_id
     WHERE c.secret_hash = $1 AND c.expires_at > now() AND u.active`,
    [bearerDigest(header)],
  );
  if (!actor) throw new AccessError(401, "UNAUTHORIZED");
  return actor.id;
}

export async function personalTokens(pool: Pool, actor: string) {
  const { rows } = await pool.query<Token>(
    `SELECT id, name, expires_at AS "expiresAt" FROM credentials
     WHERE user_id = $1 AND expires_at > now() ORDER BY name, id`, [actor],
  );
  return { tokens: rows };
}

export async function changeToken(pool: Pool, actor: string, change: Change) {
  const { project } = change;
  const owner = project === null ? actor : null;
  return mutate(pool, async client => {
    if (project === null) {
      const active = await client.query("SELECT 1 FROM users WHERE id = $1 AND active", [actor]);
      if (!active.rowCount) throw new AccessError(401, "UNAUTHORIZED");
    } else {
      await requireMaintainer(client, actor, project);
    }

    let name: string;
    if (change.kind === "create") {
      name = change.name.trim();
    } else {
      const { rows: [previous] } = await client.query<{ name: string }>(
        `DELETE FROM credentials WHERE id = $1
         AND user_id IS NOT DISTINCT FROM $2 AND project_id IS NOT DISTINCT FROM $3 RETURNING name`,
        [change.id, owner, project],
      );
      if (!previous) throw new AccessError(404, "NOT_FOUND");
      name = previous.name;
      if (change.kind === "revoke") {
        await record(client, actor, "token.revoked", name, project);
        return;
      }
    }
    const secret = newSecret();
    const { rows: [token] } = await client.query<Token>(
      `INSERT INTO credentials(user_id, project_id, name, secret_hash, expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '30 days')
       RETURNING id, name, expires_at AS "expiresAt"`,
      [owner, project, name, digest(secret)],
    );
    await record(client, actor, change.kind === "rotate" ? "token.rotated" : "token.created", name, project);
    return { token, secret };
  });
}
