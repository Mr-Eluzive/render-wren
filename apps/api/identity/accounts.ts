import type { Pool } from "pg";
import { AccessError, mutate, record, requireOperator, writeAs, type SessionWriter } from "../../../packages/db/identity/index.ts";
import type { components } from "../../../packages/sdk/index.ts";
import { digest, hashPassword, newSecret, verifyPassword } from "./secrets.ts";

export type User = components["schemas"]["User"];
type Session = components["schemas"]["Session"];

export function normalizeEmail(input: string) {
  const email = input.normalize("NFKC").trim().toLowerCase();
  const [local, domain, extra] = email.split("@");
  if (email.length > 254 || local.length > 64 || !domain || extra !== undefined ||
      !local.split(".").every(part => /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/.test(part)) ||
      !domain.split(".").every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
    throw new AccessError(400, "INVALID_EMAIL");
  }
  return email;
}

export function validatePassword(password: string) {
  const length = Array.from(password).length;
  if (length < 12 || length > 128 || !password.trim() || !password.isWellFormed()) {
    throw new AccessError(400, "INVALID_PASSWORD");
  }
}

export async function invite(pool: Pool, writer: SessionWriter, input: string) {
  const email = normalizeEmail(input);
  return writeAs(pool, writer, async (client, actor) => {
    await requireOperator(client, actor);
    const existing = await client.query("SELECT 1 FROM users WHERE email = $1", [email]);
    if (existing.rowCount) throw new AccessError(409, "EMAIL_IN_USE");
    const secret = newSecret();
    await client.query(
      `INSERT INTO invitations(email, secret_hash, expires_at) VALUES ($1, $2, now() + interval '24 hours')
       ON CONFLICT (email) DO UPDATE SET secret_hash = excluded.secret_hash, expires_at = excluded.expires_at`,
      [email, digest(secret)],
    );
    await record(client, actor, "invitation.created", email);
    return { secret };
  });
}

export async function accept(pool: Pool, secret: string, password: string) {
  validatePassword(password);
  const hash = await hashPassword(password);
  await mutate(pool, async client => {
    const { rows: [invitation] } = await client.query<{ email: string }>(
      `DELETE FROM invitations WHERE secret_hash = $1 AND expires_at > clock_timestamp() RETURNING email`,
      [digest(secret)],
    );
    if (!invitation) throw new AccessError(400, "INVALID_INVITATION");
    const { rows: [user] } = await client.query<{ id: string }>(
      "INSERT INTO users(email, password_hash) VALUES ($1, $2) RETURNING id",
      [invitation.email, hash],
    );
    await record(client, user.id, "invitation.accepted", invitation.email);
  });
}

export async function login(pool: Pool, input: string, password: string) {
  const email = normalizeEmail(input);
  const { rows: [account] } = await pool.query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE email = $1 AND active", [email],
  );
  const valid = await verifyPassword(password, account?.password_hash);
  if (!account || !valid) throw new AccessError(401, "UNAUTHORIZED");
  return mutate(pool, async client => {
    const { rows: [user] } = await client.query<User>(
      "SELECT id, email, operator, active FROM users WHERE id = $1 AND password_hash = $2 AND active",
      [account.id, account.password_hash],
    );
    if (!user) throw new AccessError(401, "UNAUTHORIZED");
    const secret = newSecret();
    const csrf = newSecret();
    await client.query(
      `INSERT INTO sessions(user_id, secret_hash, csrf, expires_at) VALUES ($1, $2, $3, now() + interval '12 hours')`,
      [user.id, digest(secret), csrf],
    );
    await record(client, user.id, "session.created", user.email);
    return { secret, session: { user, csrf } };
  });
}

export async function readSession(pool: Pool, secret: string | undefined): Promise<Session> {
  if (!secret) throw new AccessError(401, "UNAUTHORIZED");
  const { rows: [row] } = await pool.query<User & { csrf: string }>(
    `SELECT u.id, u.email, u.operator, u.active, s.csrf
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.secret_hash = $1 AND s.expires_at > now() AND u.active`,
    [digest(secret)],
  );
  if (!row) throw new AccessError(401, "UNAUTHORIZED");
  const { csrf, ...user } = row;
  return { user, csrf };
}

export async function logout(pool: Pool, writer: SessionWriter) {
  await writeAs(pool, writer, async (client, actor) => {
    const result = await client.query<{ email: string }>(
      `DELETE FROM sessions s USING users u
       WHERE s.user_id = u.id AND u.id = $1 AND s.secret_hash = $2 RETURNING u.email`,
      [actor, writer.sessionHash],
    );
    if (result.rowCount) await record(client, actor, "session.revoked", result.rows[0].email);
  });
}
