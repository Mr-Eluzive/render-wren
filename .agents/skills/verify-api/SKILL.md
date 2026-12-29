---
name: verify-api
description: Verify RenderWren account sessions, CSRF, project permissions, token rotation and revocation through live Fastify and PostgreSQL.
---

# Verify the identity API

## Launch and doctor

Follow [offline setup](../../../deploy/README.md) with Docker, Bash and OpenSSL. Run `docker image inspect renderwren-mirror:02 renderwren-postgres:02 --format '{{.Id}}'` and expect two image IDs. Use only the temporary loopback databases created by the launcher.

## Drive

Run `bash deploy/offline.sh` at the repository root. It tests committed HEAD. For local changes follow [workspace verification](../../../README.md#verify-the-workspace) through `pnpm verify:identity`. The harness launches the bootstrap CLI twice, checks the second fails, and signs the operator into Fastify. It uses a fresh `renderwren_http_test` database and an ephemeral HTTP port. Review the [feature map](features/README.md).

## Evidence and cleanup

For CI submission, polling and private images, follow [verify-ingest](../verify-ingest/SKILL.md). Only the submitting token can poll the run. A personal credential needs a current grant to read its screenshot.

Read `identity.json`, `projects.json` and `transcript.log` under `evidence/offline-<commit>/`. A removed team grant must turn a successful Cards read into 404. Any stale success fails the run. Keep credentials and request headers out of evidence. The harness closes the API and removes the database on exit. Avoid concurrent runs in the same checkout.
