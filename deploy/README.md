# Run the offline Phase 01 checks

Use Docker with Linux containers. Build the dependency mirror once on a connected host with the same CPU architecture as the runner.

```sh
docker build -f deploy/Dockerfile -t renderwren-mirror:01 .
```

The Dockerfile pins Node and the Playwright browser image by digest. It verifies the pnpm tarball by SHA-512 and fills the pnpm store from the lockfile. Only package metadata enters the build. Rebuild the mirror when the toolchain or lockfile changes.

To move the mirror between hosts, run `docker save -o mirror.tar renderwren-mirror:01` on the builder. Transfer the archive and repository through your trusted channel. Run `docker load -i mirror.tar` on the runner.

From the repository root, run:

```sh
bash deploy/offline.sh
```

The script tests **committed HEAD** in a disposable container. Docker disables networking and limits the container to four CPUs and 8 GiB. The runner checks the interfaces, installs from the mirror with `--offline`, regenerates the SDK, and compares it with the committed copy. It runs the type, unit, HTTP, performance, and browser checks. Only loopback connects the clients to the temporary servers.

Read `evidence/offline-<commit>/transcript.log`, `contracts.json`, `perf.json`, and `storybook/`. A failed assertion exits nonzero. The container exits after the checks. The host retains the evidence. Keep the mirror for the next run. This image contains development tools and synthetic tests. Production installation and recovery belong to phase 09.
