import type { components } from "../../sdk/generated.ts";

export type Role = components["schemas"]["Role"];
export type Source = components["schemas"]["Source"];
const rank: Record<Role, number> = { viewer: 1, reviewer: 2, maintainer: 3 };

export class AccessError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function projectRole(sources: Source[], minimum: Role = "viewer"): Role {
  let best: Role | undefined;
  for (const { role } of sources) {
    if (!best || rank[role] > rank[best]) best = role;
  }
  if (!best) throw new AccessError(404, "NOT_FOUND");
  if (rank[best] < rank[minimum]) throw new AccessError(403, "FORBIDDEN");
  return best;
}

export function requireCoverage(hasMaintainers: boolean, hasOperator: boolean) {
  if (!hasMaintainers) throw new AccessError(409, "LAST_MAINTAINER");
  if (!hasOperator) throw new AccessError(409, "LAST_OPERATOR");
}
