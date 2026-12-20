import { argon2, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);
const cost = { memory: 65536, passes: 3, parallelism: 1, tagLength: 32 };
const prefix = `$argon2id$v=19$m=${cost.memory},t=${cost.passes},p=${cost.parallelism}$`;

function encode(bytes: Buffer) {
  return bytes.toString("base64").replace(/=+$/, "");
}

export async function hashPassword(password: string) {
  const nonce = randomBytes(16);
  const tag = await derive("argon2id", { ...cost, nonce, message: password });
  return `${prefix}${encode(nonce)}$${encode(tag)}`;
}

export async function verifyPassword(password: string, hash: string | undefined) {
  const encoded = hash?.startsWith(prefix) ? hash.slice(prefix.length) : "";
  const match = /^([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/.exec(encoded);
  // Unknown accounts still incur the same Argon2 work.
  const nonce = match ? Buffer.from(match[1], "base64") : randomBytes(16);
  const expected = match ? Buffer.from(match[2], "base64") : Buffer.alloc(cost.tagLength);
  const actual = await derive("argon2id", { ...cost, nonce, message: password });
  return timingSafeEqual(actual, expected) && match !== null;
}

export function newSecret() {
  return randomBytes(32).toString("base64url");
}

export function digest(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}
