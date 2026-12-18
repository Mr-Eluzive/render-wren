# ADR 001 · A monorepo with a separate comparison process

**Proposed** · R1, R7, R8

A CLI upload can occupy a connection for minutes. Decoding images can consume every CPU core. Neither should prevent a reviewer from opening a run.

Use a pnpm TypeScript workspace. Serve a static React client, a Fastify HTTP API and a separate Node worker from an on-premises Compose deployment with PostgreSQL and a persistent artifact volume. Publish the CLI separately. Use the same application modules and migrations across server processes. Put TLS and request limits at the ingress. Start with one host. Scale workers against queue age and CPU saturation.

A single web process with synchronous comparison is cheaper to install but couples UI latency to image decoding. Independent microservices with their own databases complicate atomic run completion. A Go upload service remains an option if a measured streaming bottleneck survives tuning. The language choice is provisional until the mixed-load experiment.

Reserve API connections for reads, cap concurrent uploads per project, bound stream buffers and reject overload with Retry-After. Limit worker memory and decoded pixels. A worker crash should delay results while completed runs remain readable. Validate with the [plan](../plan.md).

## Comparison worker and later rewrite

**Node.js first confirmed.** Start with Sharp to decode and encode and pixelmatch for comparison. Match the exact RGBA policy in ADR 005, including antialiasing and transparent pixels. Use an exact byte comparison for the verdict if library defaults omit differences. Bound worker concurrency independently of API traffic.

Keep one engine boundary in packages/compare. The worker loads validated images, calls the engine and persists its output before publishing a completed result. The engine never sees credentials, SQL or provider keys.

```ts
type Frame = { width: number, height: number, rgba: Uint8Array }
type Delta =
  | { kind: "equal" }
  | { kind: "resized", before: [number, number], after: [number, number] }
  | { kind: "changed", pixels: number, mask: Uint8Array,
      regions: Array<{ x: number, y: number, width: number, height: number }> }
interface ComparisonEngine {
  compare(before: Frame, after: Frame): Promise<Delta>
}
```

A matching verified digest skips decoding. For other equal-size images count each changed pixel once and derive the percentage from the pixel count and area. Store thumbnails and transparent mask PNGs through the artifact provider. Persist their references, bounded region summaries, counts, engine version and accessibility deltas. Precompute run totals once per committed result without double-counting retries. The web client loads summary and visible thumbnails first, then the selected case's full images. Switching overlays should reuse downloaded bytes.

In 05 record decode, comparison, encoding and storage time separately, peak RSS and pairs per second. After v1 prototype a Rust engine behind the same interface. Replay identical fixtures including alpha-only edits, resizing and corrupt inputs. Require identical classifications, counts and decoded masks, no API or database change and a measured improvement on the reference host before switching. Keep Node as a rollback option. If storage dominates, address that bottleneck before replacing compute.
