# ADR 001 · A monorepo with a separate comparison process

**Proposed** · R1, R7, R8

A CLI upload can occupy a connection for minutes. Decoding images can consume every CPU core. Neither should prevent a reviewer from opening a run.

Use a pnpm TypeScript workspace. Serve a static React client, a Fastify HTTP API and a separate Node worker from an on-premises Compose deployment with PostgreSQL and a persistent artifact volume. Publish the CLI separately. Use the same application modules and migrations across server processes. Put TLS and request limits at the ingress. Start with one host. Scale workers against queue age and CPU saturation.

A single web process with synchronous comparison is cheaper to install but couples UI latency to image decoding. Independent microservices with their own databases complicate atomic run completion. A Go upload service remains an option if a measured streaming bottleneck survives tuning. The language choice is provisional until the mixed-load experiment.

Reserve API connections for reads, cap concurrent uploads per project, bound stream buffers and reject overload with Retry-After. Limit worker memory and decoded pixels. A worker crash should delay results while completed runs remain readable. Validate with the [plan](../plan.md).
