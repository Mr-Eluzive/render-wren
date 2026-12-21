import assert from "node:assert/strict";
import { test } from "node:test";
import { projectRole, requireCoverage, type Role, type Source } from "./index.ts";

const roles: Role[] = ["viewer", "reviewer", "maintainer"];
const optional = [undefined, ...roles];

test("direct and two independent team grants resolve to the highest available role", () => {
  for (const direct of optional) {
    for (const design of optional) {
      for (const docs of optional) {
        const sources: Source[] = [];
        if (direct) sources.push({ kind: "user", name: "Ada", role: direct });
        if (design) sources.push({ kind: "team", name: "Design", role: design });
        if (docs) sources.push({ kind: "team", name: "Docs", role: docs });
        const best = roles.findLast(role => [direct, design, docs].includes(role));
        for (const minimum of roles) {
          const check = () => projectRole(sources, minimum);
          if (!best) assert.throws(check, { status: 404, code: "NOT_FOUND" });
          else if (roles.indexOf(best) < roles.indexOf(minimum)) {
            assert.throws(check, { status: 403, code: "FORBIDDEN" });
          } else assert.equal(check(), best);
        }
      }
    }
  }
});

test("each project must retain an active maintainer and the instance an active operator", () => {
  assert.doesNotThrow(() => requireCoverage(true, true));
  assert.throws(() => requireCoverage(false, true), { status: 409, code: "LAST_MAINTAINER" });
  assert.throws(() => requireCoverage(true, false), { status: 409, code: "LAST_OPERATOR" });
  assert.throws(() => requireCoverage(false, false), { status: 409, code: "LAST_MAINTAINER" });
});
