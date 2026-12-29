#!/usr/bin/env bash
set -euxo pipefail
echo "Checking $COMMIT with $MIRROR"
node -e 'const net = require("node:os").networkInterfaces(); console.log(net); require("node:assert")(Object.values(net).flat().every(address => address.internal))'
test "$(node -v)" = "v$(cat .node-version)"
test "pnpm@$(pnpm -v)" = "$(node -p 'require("./package.json").packageManager')"
pnpm install --offline --frozen-lockfile
cp packages/sdk/generated.ts /tmp/expected.ts
pnpm generate
diff -u /tmp/expected.ts packages/sdk/generated.ts
pnpm typecheck
pnpm test
pnpm verify:contracts
pnpm perf
node tests/storage/live.ts
node tests/storage/perf.ts
pnpm verify:formal
pnpm --filter @renderwren/reference build
pnpm --filter @renderwren/web build
node --test packages/db/identity/db.test.ts
node --test packages/db/runs/*.test.ts
node tests/identity/live.ts
node tests/perf/ingest.ts
pnpm verify:storybook
