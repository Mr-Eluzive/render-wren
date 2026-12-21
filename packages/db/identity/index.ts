import type { Pool, PoolClient } from "pg";
import { AccessError, projectRole, requireCoverage, type Role, type Source } from "../../domain/access/index.ts";
import type { components } from "../../sdk/generated.ts";
import { snapshot, writeAs, type SessionWriter } from "./transaction.ts";

export { AccessError, type Role };
export { migrate, mutate, writeAs, type SessionWriter } from "./transaction.ts";

type Schema = components["schemas"];
type AuditRow = Omit<Schema["Audit"], "at"> & { at: Date };

function found<T>(row: T | undefined): T {
  if (!row) throw new AccessError(404, "NOT_FOUND");
  return row;
}

export async function requireOperator(client: PoolClient, actor: string) {
  const result = await client.query("SELECT 1 FROM users WHERE id = $1 AND active AND operator", [actor]);
  if (!result.rowCount) throw new AccessError(403, "FORBIDDEN");
}

async function projects(db: Pool | PoolClient, actor: string, project?: string) {
  const result = await db.query<Schema["Project"]>(`
    SELECT p.id, p.name, max(g.role) AS role,
      json_agg(json_build_object('kind', g.kind, 'name', g.name, 'role', g.role)
        ORDER BY g.kind DESC, g.name) AS sources
    FROM active_grants g JOIN projects p ON p.id = g.project_id
    WHERE g.user_id = $1 AND ($2::uuid IS NULL OR p.id = $2)
    GROUP BY p.id ORDER BY p.name`, [actor, project]);
  return result.rows;
}

async function getProject(db: Pool | PoolClient, actor: string, project: string, minimum: Role) {
  const [row] = await projects(db, actor, project);
  projectRole(row?.sources ?? [], minimum);
  return row;
}

export async function requireMaintainer(client: PoolClient, actor: string, project: string) {
  await getProject(client, actor, project, "maintainer");
}

async function checkCoverage(client: PoolClient) {
  const { rows: [state] } = await client.query<{ maintained: boolean; operated: boolean }>(`
    SELECT NOT EXISTS (
      SELECT FROM projects p WHERE NOT EXISTS (
        SELECT FROM active_grants WHERE project_id = p.id AND role = 'maintainer'
      )
    ) AS maintained, EXISTS (SELECT FROM users WHERE active AND operator) AS operated`);
  requireCoverage(state.maintained, state.operated);
}

export async function record(client: PoolClient, actor: string, action: string, target: string, project?: string | null) {
  await client.query("INSERT INTO audit_log (actor_id, action, target, project_id) VALUES ($1, $2, $3, $4)",
    [actor, action, target, project]);
}

async function history(client: PoolClient, project?: string) {
  const { rows } = await client.query<AuditRow>(`
    SELECT u.email AS actor, a.action, a.target, a.at
    FROM audit_log a JOIN users u ON a.actor_id = u.id
    WHERE ${project ? "a.project_id = $1" : "a.project_id IS NULL"}
    ORDER BY a.at DESC, a.id DESC LIMIT 100`, project ? [project] : []);
  return rows.map(row => ({ ...row, at: row.at.toISOString() }));
}

async function userEmail(client: PoolClient, id: string, activeOnly: boolean) {
  const { rows } = await client.query<{ email: string }>(
    "SELECT email FROM users WHERE id = $1 AND (active OR NOT $2)", [id, activeOnly]);
  return found(rows[0]).email;
}

async function teamName(client: PoolClient, id: string) {
  const { rows } = await client.query<{ name: string }>("SELECT name FROM teams WHERE id = $1", [id]);
  return found(rows[0]).name;
}

export function access(pool: Pool) {
  return {
    directory(actor: string) {
      return snapshot(pool, async client => {
        const { rows: [user] } = await client.query<{ operator: boolean }>(`
          SELECT operator FROM users WHERE id = $1 AND active AND (operator OR EXISTS (
            SELECT FROM active_grants WHERE user_id = $1 AND role = 'maintainer'
          ))`, [actor]);
        if (!user) throw new AccessError(403, "FORBIDDEN");
        const users = await client.query<Schema["User"]>(
          "SELECT id, email, operator, active FROM users WHERE active OR $1 ORDER BY email", [user.operator]);
        const teams = await client.query<Schema["Team"]>(`
          SELECT id, name, ARRAY(
            SELECT user_id FROM team_members WHERE team_id = teams.id AND $1 ORDER BY user_id
          ) AS "memberIds" FROM teams ORDER BY name`, [user.operator]);
        return { users: users.rows, teams: teams.rows };
      });
    },

    setActive(writer: SessionWriter, id: string, active: boolean) {
      return writeAs(pool, writer, async (client, actor) => {
        await requireOperator(client, actor);
        const { rows } = await client.query<{ email: string }>(
          "UPDATE users SET active = $2 WHERE id = $1 RETURNING email", [id, active]);
        const { email } = found(rows[0]);
        if (!active) {
          await checkCoverage(client);
          await client.query("DELETE FROM sessions WHERE user_id = $1", [id]);
          await client.query("DELETE FROM credentials WHERE user_id = $1", [id]);
        }
        await record(client, actor, active ? "user.enabled" : "user.disabled", email);
      });
    },

    createTeam(writer: SessionWriter, name: string) {
      return writeAs<Schema["Team"]>(pool, writer, async (client, actor) => {
        await requireOperator(client, actor);
        const { rows } = await client.query<{ id: string }>(
          "INSERT INTO teams (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id", [name]);
        if (!rows.length) throw new AccessError(409, "TEAM_EXISTS");
        await record(client, actor, "team.created", name);
        return { id: rows[0].id, name, memberIds: [] };
      });
    },

    setMember(writer: SessionWriter, team: string, user: string, present: boolean) {
      return writeAs(pool, writer, async (client, actor) => {
        await requireOperator(client, actor);
        const name = await teamName(client, team);
        const email = await userEmail(client, user, present);
        const changed = await client.query(present
          ? "INSERT INTO team_members (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
          : "DELETE FROM team_members WHERE team_id = $1 AND user_id = $2", [team, user]);
        if (!changed.rowCount) return;
        if (!present) await checkCoverage(client);
        await record(client, actor, present ? "member.added" : "member.removed", `${name}: ${email}`);
      });
    },

    listProjects(actor: string) {
      return projects(pool, actor);
    },

    createProject(writer: SessionWriter, name: string, maintainerId: string) {
      return writeAs(pool, writer, async (client, actor) => {
        await requireOperator(client, actor);
        const email = await userEmail(client, maintainerId, true);
        const { rows } = await client.query<{ id: string }>(
          "INSERT INTO projects (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id", [name]);
        if (!rows.length) throw new AccessError(409, "PROJECT_EXISTS");
        const { id } = rows[0];
        await client.query("INSERT INTO user_grants (project_id, user_id, role) VALUES ($1, $2, 'maintainer')",
          [id, maintainerId]);
        await record(client, actor, "project.created", name);
        await record(client, actor, "grant.maintainer", `${email} (user ${maintainerId})`, id);
        return { id };
      });
    },

    getProject(actor: string, project: string, minimum: Role = "viewer") {
      return getProject(pool, actor, project, minimum);
    },

    settings(actor: string, project: string) {
      return snapshot(pool, async client => {
        await requireMaintainer(client, actor, project);
        const grants = await client.query<Schema["Grant"]>(`
          SELECT 'user' AS kind, u.id, u.email AS name, g.role
          FROM user_grants g JOIN users u ON u.id = g.user_id WHERE g.project_id = $1
          UNION ALL
          SELECT 'team', t.id, t.name, g.role
          FROM team_grants g JOIN teams t ON t.id = g.team_id WHERE g.project_id = $1
          ORDER BY kind DESC, name`, [project]);
        const tokens = await client.query<{ id: string; name: string; expires_at: Date }>(
          "SELECT id, name, expires_at FROM credentials WHERE project_id = $1 ORDER BY name, id", [project]);
        return {
          grants: grants.rows,
          tokens: tokens.rows.map(({ id, name, expires_at }) => ({ id, name, expiresAt: expires_at.toISOString() })),
          audit: await history(client, project),
        };
      });
    },

    setGrant(writer: SessionWriter, project: string, kind: Source["kind"], id: string, role: Role | null) {
      return writeAs(pool, writer, async (client, actor) => {
        await requireMaintainer(client, actor, project);
        const name = kind === "user" ? await userEmail(client, id, role !== null) : await teamName(client, id);
        const table = kind === "user" ? "user_grants" : "team_grants";
        const column = kind === "user" ? "user_id" : "team_id";
        const changed = role === null
          ? await client.query(`DELETE FROM ${table} WHERE project_id = $1 AND ${column} = $2`, [project, id])
          : await client.query(`
              INSERT INTO ${table} (project_id, ${column}, role) VALUES ($1, $2, $3)
              ON CONFLICT (project_id, ${column}) DO UPDATE SET role = excluded.role
              WHERE ${table}.role <> excluded.role`, [project, id, role]);
        if (!changed.rowCount) return;
        if (role !== "maintainer") await checkCoverage(client);
        await record(client, actor, `grant.${role ?? "removed"}`, `${name} (${kind} ${id})`, project);
      });
    },

    audit(actor: string) {
      return snapshot(pool, async client => {
        await requireOperator(client, actor);
        return history(client);
      });
    },
  };
}
