import { text } from "node:stream/consumers";
import { Pool } from "pg";
import { AccessError, migrate, mutate, record } from "../../../packages/db/identity/index.ts";
import { normalizeEmail, type User, validatePassword } from "./accounts.ts";
import { hashPassword } from "./secrets.ts";

export async function bootstrap(pool: Pool, input: string, password: string): Promise<User> {
  const email = normalizeEmail(input);
  validatePassword(password);
  const hash = await hashPassword(password);
  return mutate(pool, async client => {
    const { rows: [user] } = await client.query<User>(
      `INSERT INTO users(email, password_hash, operator)
       SELECT $1, $2, true WHERE NOT EXISTS (SELECT 1 FROM users)
       RETURNING id, email, operator, active`,
      [email, hash],
    );
    if (!user) throw new AccessError(409, "ALREADY_BOOTSTRAPPED");
    await record(client, user.id, "operator.created", user.email);
    return user;
  });
}

if (import.meta.main) {
  const connectionString = process.env.DATABASE_URL;
  const email = process.argv[2];
  if (!connectionString || !email || process.argv.length !== 3 || process.stdin.isTTY) {
    process.stderr.write("Set DATABASE_URL, pass one operator email and pipe the password on stdin.\n");
    process.exitCode = 1;
  } else {
    const pool = new Pool({ connectionString });
    try {
      const password = (await text(process.stdin)).replace(/\r?\n$/, "");
      await migrate(pool);
      await bootstrap(pool, email, password);
      process.stdout.write("Operator created.\n");
    } catch (error) {
      const reason = error instanceof AccessError ? error.code : "DATABASE_ERROR";
      process.stderr.write(`Bootstrap failed: ${reason}\n`);
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  }
}
