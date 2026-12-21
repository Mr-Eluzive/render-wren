import assert from "node:assert/strict";
import { test } from "node:test";
import { Pool } from "pg";
import { access, AccessError, migrate, mutate } from "./index.ts";

const forbidden = { status: 403, code: "FORBIDDEN" };
const hidden = { status: 404, code: "NOT_FOUND" };
const last = { status: 409, code: "LAST_MAINTAINER" };

async function onlyOneSucceeds(first: Promise<void>, second: Promise<void>) {
  const results = await Promise.allSettled([first, second]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  const failure = results.find(result => result.status === "rejected");
  assert.ok(failure?.reason instanceof AccessError);
  const { status, code } = failure.reason;
  assert.deepEqual({ status, code }, last);
}

test("identity on disposable PostgreSQL", async t => {
  const url = URL.parse(process.env.DATABASE_URL ?? "");
  const loopback = ["127.0.0.1", "localhost", "[::1]"];
  assert.ok(url && ["postgres:", "postgresql:"].includes(url.protocol)
    && loopback.includes(url.hostname) && url.pathname === "/renderwren_test" && !url.search && !url.hash,
  "DATABASE_URL must point to a disposable loopback renderwren_test database");

  const pool = new Pool({ connectionString: url.href });
  const sql = await pool.connect();
  t.after(async () => {
    sql.release();
    await pool.end();
  });
  assert.ok(loopback.includes(sql.host) || sql.host === "::1");
  assert.equal((await sql.query("SELECT current_database() AS db")).rows[0].db, "renderwren_test");

  const db = access(pool);
  async function user(email: string, operator = false) {
    const { rows } = await sql.query<{ id: string }>(
      "INSERT INTO users (email, password_hash, operator) VALUES ($1, 'unused', $2) RETURNING id",
      [email, operator]);
    return rows[0].id;
  }
  async function session(userId: string) {
    const { rows } = await sql.query<{ sessionHash: string }>(`
      INSERT INTO sessions(user_id, secret_hash, csrf, expires_at)
      VALUES ($1, gen_random_uuid()::text, 'unused', now() + interval '1 hour')
      RETURNING secret_hash AS "sessionHash"`, [userId]);
    return { userId, sessionHash: rows[0].sessionHash };
  }
  async function effective(id: string) {
    const { rows } = await sql.query(`
      SELECT p.name, max(grants.role) AS role FROM (
        SELECT project_id, role FROM user_grants WHERE user_id = $1
        UNION ALL
        SELECT project_id, role FROM team_members JOIN team_grants USING (team_id) WHERE user_id = $1
      ) grants JOIN projects p ON p.id = grants.project_id
      WHERE EXISTS (SELECT FROM users WHERE id = $1 AND active)
      GROUP BY p.name ORDER BY p.name`, [id]);
    return rows;
  }

  await migrate(pool);
  const operator = await user("ops@example.org", true);
  const maintainer = await user("owner@example.org");
  const ada = await user("ada@example.org");
  const ops = await session(operator);
  const owner = await session(maintainer);
  const member = await session(ada);
  const { id: buttons } = await db.createProject(ops, "Buttons", maintainer);
  const { id: cards } = await db.createProject(ops, "Cards", maintainer);
  const { id: design } = await db.createTeam(ops, "Design");

  await t.test("repeat migration preserves seeded data and constraints", async () => {
    await Promise.all([migrate(pool), migrate(pool)]);
    assert.deepEqual(await effective(maintainer), [
      { name: "Buttons", role: "maintainer" }, { name: "Cards", role: "maintainer" },
    ]);
    await assert.rejects(user("ada@example.org"), { code: "23505" });
    await assert.rejects(sql.query("INSERT INTO user_grants VALUES ($1, $2, 'viewer')", [buttons, maintainer]),
      { code: "23505" });
    await assert.rejects(sql.query("INSERT INTO team_members VALUES ($1, gen_random_uuid())", [design]),
      { code: "23503" });
    await assert.rejects(sql.query("INSERT INTO team_grants VALUES (gen_random_uuid(), $1, 'viewer')", [design]),
      { code: "23503" });
    for (const owners of [[null, null], [ada, cards]]) {
      await assert.rejects(sql.query(`
        INSERT INTO credentials (user_id, project_id, name, secret_hash, expires_at)
        VALUES ($1, $2, 'invalid', 'unused', now())`, [...owners]), { code: "23514" });
    }
  });

  await t.test("a failed transaction publishes neither the change nor its audit", async () => {
    await assert.rejects(mutate(pool, async client => {
      await client.query("INSERT INTO teams (name) VALUES ('Rollback')");
      await client.query("INSERT INTO audit_log (actor_id, action, target) VALUES ($1, 'test', 'Rollback')", [operator]);
      throw new Error("cancel");
    }), /cancel/);
    assert.equal((await sql.query("SELECT FROM teams WHERE name = 'Rollback'")).rowCount, 0);
    assert.equal((await sql.query("SELECT FROM audit_log WHERE target = 'Rollback'")).rowCount, 0);
  });

  await t.test("instance operators have no implied project access", async () => {
    assert.deepEqual(await db.listProjects(operator), []);
    await assert.rejects(db.settings(operator, buttons), hidden);
    await assert.rejects(db.setGrant(ops, buttons, "user", operator, "maintainer"), hidden);
    await assert.rejects(db.createTeam(owner, "Denied"), forbidden);
    await assert.rejects(db.audit(maintainer), forbidden);
    await assert.rejects(db.setMember(owner, design, ada, true), forbidden);
    await assert.rejects(db.setActive(owner, operator, false), forbidden);
    await assert.rejects(db.setActive(ops, operator, false), { status: 409, code: "LAST_OPERATOR" });
  });

  await t.test("direct and inherited roles change with live team membership", async () => {
    await db.setGrant(owner, buttons, "user", ada, "viewer");
    await db.setGrant(owner, buttons, "team", design, "reviewer");
    await db.setGrant(owner, cards, "team", design, "reviewer");
    const direct = { kind: "user", name: "ada@example.org", role: "viewer" };
    const inherited = { kind: "team", name: "Design", role: "reviewer" };
    const original = [{ name: "Buttons", id: buttons, role: "viewer", sources: [direct] }];
    assert.deepEqual(await db.listProjects(ada), original);
    await assert.rejects(db.getProject(ada, cards), hidden);
    await assert.rejects(db.getProject(ada, buttons, "reviewer"), forbidden);
    await db.setMember(ops, design, ada, true);
    await db.setMember(ops, design, ada, true);
    assert.deepEqual((await db.directory(operator)).teams[0].memberIds, [ada]);
    assert.deepEqual((await db.directory(maintainer)).teams[0].memberIds, []);
    await assert.rejects(db.directory(ada), forbidden);
    assert.deepEqual(await effective(ada), [
      { name: "Buttons", role: "reviewer" }, { name: "Cards", role: "reviewer" },
    ]);
    assert.deepEqual(await db.listProjects(ada), [
      { name: "Buttons", id: buttons, role: "reviewer", sources: [direct, inherited] },
      { name: "Cards", id: cards, role: "reviewer", sources: [inherited] },
    ]);
    assert.equal((await db.getProject(ada, buttons, "reviewer")).role, "reviewer");
    await assert.rejects(db.settings(ada, buttons), forbidden);
    await assert.rejects(db.setGrant(member, buttons, "user", ada, "maintainer"), forbidden);
    const { id: second } = await db.createTeam(ops, "Second");
    await db.setGrant(owner, buttons, "team", second, "maintainer");
    await db.setMember(ops, second, ada, true);
    assert.equal((await db.getProject(ada, buttons)).role, "maintainer");
    assert.equal((await db.settings(ada, buttons)).grants.length, 4);
    await db.setMember(ops, second, ada, false);
    assert.equal((await db.getProject(ada, buttons)).role, "reviewer");
    await db.setMember(ops, design, ada, false);
    assert.deepEqual(await db.listProjects(ada), original);
    assert.deepEqual(await effective(ada), [{ name: "Buttons", role: "viewer" }]);
    await assert.rejects(db.getProject(ada, cards), hidden);
    await assert.rejects(db.getProject(ada, buttons, "reviewer"), forbidden);
  });

  await t.test("last active maintainer survives grant changes, team removal and disabling", async () => {
    const before = await db.settings(maintainer, buttons);
    await assert.rejects(db.setGrant(owner, buttons, "user", maintainer, null), last);
    await assert.rejects(db.setGrant(owner, buttons, "user", maintainer, "viewer"), last);
    await assert.rejects(db.setActive(ops, maintainer, false), last);
    assert.deepEqual(await db.settings(maintainer, buttons), before);
    await db.setMember(ops, design, ada, true);
    await db.setGrant(owner, cards, "team", design, "maintainer");
    await db.setGrant(owner, cards, "user", maintainer, null);
    await assert.rejects(db.setMember(ops, design, ada, false), last);
    await assert.rejects(db.setGrant(member, cards, "team", design, "reviewer"), last);
    await assert.rejects(db.setActive(ops, ada, false), last);
    assert.deepEqual(await effective(ada), [
      { name: "Buttons", role: "reviewer" }, { name: "Cards", role: "maintainer" },
    ]);
  });

  await t.test("concurrent direct removals leave one live maintainer", async () => {
    const { id } = await db.createProject(ops, "Race", maintainer);
    await db.setGrant(owner, id, "user", ada, "maintainer");
    await onlyOneSucceeds(
      db.setGrant(owner, id, "user", maintainer, null),
      db.setGrant(member, id, "user", ada, null),
    );
    assert.equal((await sql.query("SELECT FROM user_grants WHERE project_id = $1 AND role = 'maintainer'", [id])).rowCount, 1);
    assert.equal((await sql.query("SELECT FROM audit_log WHERE project_id = $1 AND action = 'grant.removed'", [id])).rowCount, 1);
  });

  await t.test("concurrent team removal and account disablement cannot orphan a project", async () => {
    const first = await user("first@example.org");
    const second = await user("second@example.org");
    const { id: team } = await db.createTeam(ops, "Backup");
    const { id } = await db.createProject(ops, "Mixed", first);
    await db.setMember(ops, team, second, true);
    await db.setGrant(await session(first), id, "team", team, "maintainer");
    await onlyOneSucceeds(db.setMember(ops, team, second, false), db.setActive(ops, first, false));
    assert.deepEqual([...(await effective(first)), ...(await effective(second))], [{ name: "Mixed", role: "maintainer" }]);
  });

  await t.test("disabling a user removes only their sessions and personal credentials", async () => {
    const id = await user("disabled@example.org");
    await db.setGrant(owner, buttons, "user", id, "maintainer");
    const stale = await session(id);
    await sql.query(`
      INSERT INTO credentials (user_id, project_id, name, secret_hash, expires_at)
      VALUES ($1, NULL, 'personal', 'unused1', now() + interval '1 hour'),
             (NULL, $2, 'project', 'unused2', now() + interval '1 hour'),
             (NULL, $3, 'other', 'unused3', now() + interval '1 hour')`, [id, buttons, cards]);
    await db.setActive(ops, id, false);
    assert.deepEqual(await db.listProjects(id), []);
    await assert.rejects(db.settings(id, buttons), hidden);
    await assert.rejects(db.setGrant(stale, buttons, "user", ada, "maintainer"), { status: 401 });
    await assert.rejects(db.createProject(ops, "Invalid", id), hidden);
    await assert.rejects(db.setGrant(owner, buttons, "user", maintainer, null), last);
    assert.equal((await sql.query("SELECT FROM sessions WHERE user_id = $1", [id])).rowCount, 0);
    assert.deepEqual((await sql.query("SELECT name FROM credentials ORDER BY name")).rows,
      [{ name: "other" }, { name: "project" }]);
    assert.deepEqual((await db.settings(maintainer, buttons)).tokens.map(token => token.name), ["project"]);
    assert.equal((await db.directory(maintainer)).users.some(u => u.id === id), false);
    await db.setActive(ops, id, true);
    await assert.rejects(db.setGrant(stale, buttons, "user", ada, "maintainer"), { status: 401 });
    assert.equal((await db.getProject(id, buttons)).role, "maintainer");
  });

  await t.test("project and instance audit histories are scoped, ordered and bounded", async () => {
    const { audit } = await db.settings(maintainer, buttons);
    assert.ok(audit.every(row => row.action.startsWith("grant.")));
    assert.match(audit[0].target, /^disabled@example\.org \(user [a-f0-9-]{36}\)$/);
    assert.equal(audit[0].actor, "owner@example.org");
    assert.equal(audit[0].action, "grant.maintainer");
    assert.equal(new Date(audit[0].at).toISOString(), audit[0].at);
    assert.ok((await db.audit(operator)).every(row => !row.action.startsWith("grant.")));
    await sql.query(`
      INSERT INTO audit_log (actor_id, action, target)
      SELECT $1, 'seed', n::text FROM generate_series(1, 101) n`, [operator]);
    const instance = await db.audit(operator);
    assert.equal(instance.length, 100);
    assert.equal(instance[0].target, "101");
    assert.equal(instance.at(-1)?.target, "2");
  });
});
