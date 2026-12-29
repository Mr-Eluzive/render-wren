# Run the offline checks

Use Docker with Linux containers. Build the dependency mirror once on a connected host with the same CPU architecture as the runner.

```sh
docker build -f deploy/Dockerfile -t renderwren-mirror:02 .
bash deploy/postgres.sh pull
```

The Dockerfile pins Node and the Playwright browser image by digest. It verifies the pnpm tarball by SHA-512 and fills the pnpm store from the lockfile. Only package metadata enters the build. Rebuild the mirror when the toolchain or lockfile changes.

The pull script tags the pinned PostgreSQL 18.4 image. To move both images between hosts, run `docker save -o mirror.tar renderwren-mirror:02 renderwren-postgres:02` on the builder. Transfer the archive and repository through your trusted channel. Run `docker load -i mirror.tar` on the runner.

From the repository root, run:

```sh
bash deploy/offline.sh
```

The script tests **committed HEAD** in a disposable container with four CPUs and 8 GiB. It shares the loopback interface of a PostgreSQL container started with `--network none`. The runner checks the interfaces, installs from the mirror with `--offline`, regenerates the SDK, and compares it with the committed copy. It runs the type, unit, database, HTTP, performance, and browser checks. PostgreSQL uses a separate container and a temporary in-memory filesystem. The launcher needs Bash, Git, Docker and OpenSSL.

Read `evidence/offline-<commit>/transcript.log`, `contracts.json`, `perf.json`, `storybook/`, `identity.json`, `access/`, `projects.json`, `storage.json` and `storage-perf.json`. A failed assertion exits nonzero. The launcher removes its containers and databases on exit. Keep the images for the next run. Production installation and recovery belong to phase 09.

The [storage checks](../.agents/skills/verify-storage/SKILL.md) kill a writer mid-transfer and verify recovery on the container filesystem. The memory check runs four writers in one fresh process per batch. It verifies all 100 synthetic screenshots after each batch. Phase 02 has no comparable provider.

The [ingestion checks](../.agents/skills/verify-ingest/SKILL.md) write `ingest.json` for curl replay and revocation, `completion.json` for the bounded model, `access/` for Chromium and `ingest-perf.json` for mixed load. Review the two failing model traces and the passing guarded result alongside the SQL rollback and race tests.

The mixed benchmark seeds 100 projects and 10,000 prior runs. Four writers each upload 100 distinct PNGs to one project while 20 readers fetch its first history page. Each batch starts a fresh API process and private storage directory. The harness verifies all 400 files against their declared digests and checks receipts, references and jobs. After one warmup, the median of five history p95 values must stay within 300 ms and every measured API peak RSS increase within 256 MiB. This measures loopback traffic through JSON decoding. The client and API share a host. It excludes LAN latency, browser rendering and production storage. Phase 03 has no comparable history endpoint.

The project picker benchmark uses 20 concurrent SDK clients sharing one authenticated account with 100 visible projects. After 40 warmups, each of five runs measures 200 HTTP requests through JSON decoding. Every response must contain the expected project IDs and roles. The median of the five p95 values must stay at or below 250 ms. The API and clients share a Node event loop. This measures the local API path and excludes browser rendering, a separate LAN runner, persistent storage and future run data. Phase 01 has no comparable project picker.
