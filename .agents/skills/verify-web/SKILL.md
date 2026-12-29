---
name: verify-web
description: Verify RenderWren project visibility and saved links across two live Chromium sessions after team membership changes.
---

# Verify project access in Chromium

## Launch and doctor

Follow [offline setup](../../../deploy/README.md) with Docker, Bash and OpenSSL. Check `docker run --rm --network none renderwren-mirror:02 node -v` returns `v24.22.2`. Use only the test launcher and synthetic accounts.

## Drive

Run `bash deploy/offline.sh` from the repository root for committed HEAD. For local changes follow [workspace verification](../../../README.md#verify-the-workspace) through `pnpm verify:identity`. The harness builds the app, serves it on loopback and signs Ada in twice. Both contexts must reach My projects with distinct cookies. Follow the [feature map](features/README.md).

## Evidence and cleanup

Check branch filtering, Back, reload and saved PNG access in the [run history procedure](../verify-ingest/features/history.md).

Inspect `evidence/offline-<commit>/access/` and `transcript.log`. Cards must disappear after revocation. A saved link showing its former contents fails the test. The harness closes Chromium, the preview server, Fastify and PostgreSQL. Keep screenshots. Run one check at a time in each checkout.
