import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

type Actor = "A" | "B" | "retry";
type State = {
  receipts: number;
  queued: boolean;
  jobs: string[];
  waiting: Actor[];
  transaction: { owner: Actor; read: "pending" | "ready" | "missing" } | null;
  crashed: boolean;
};
type Variant = "guarded" | "skip receipts" | "repeat jobs";
type Step = { event: string; next: State };

function steps(s: State, variant: Variant): Step[] {
  const result: Step[] = [];
  function add(event: string, change: Partial<State>) {
    result.push({ event, next: { ...s, ...change } });
  }
  if (s.receipts < 2) add("commit receipt", { receipts: s.receipts + 1 });
  if (!s.transaction) {
    for (const actor of s.waiting) {
      add(`${actor} locks run`, {
        transaction: { owner: actor, read: "pending" }, waiting: s.waiting.filter(x => x !== actor),
      });
    }
  } else {
    const { owner: actor, read } = s.transaction;
    if (!s.crashed) {
      add(`${actor} crashes before commit, roll back`, {
        transaction: null, crashed: true, waiting: [...s.waiting, "retry"],
      });
    }
    if (s.queued && variant !== "repeat jobs") {
      add(`${actor} returns current run`, { transaction: null });
    } else if (read === "pending") {
      add(`${actor} reads ${s.receipts} receipts`, {
        transaction: { owner: actor, read: s.receipts === 2 ? "ready" : "missing" },
      });
    } else if (read === "missing" && variant !== "skip receipts") {
      add(`${actor} returns missing digests`, { transaction: null });
    } else {
      add(`${actor} commits queued state, references and two jobs`, {
        transaction: null, queued: true, jobs: [...s.jobs, "Button", "Dialog"],
      });
    }
  }
  return result;
}

function explore(variant: Variant) {
  const first: State = { receipts: 0, queued: false, jobs: [], waiting: ["A", "B"], transaction: null, crashed: false };
  const queue = [{ state: first, trace: [] as string[] }];
  const seen = new Set<string>();
  let recovered = false;
  for (const { state, trace } of queue) {
    const key = JSON.stringify(state);
    if (seen.has(key)) continue;
    seen.add(key);
    const jobsOnce = state.jobs.length === 2 && state.jobs.includes("Button") && state.jobs.includes("Dialog");
    if (state.queued ? state.receipts !== 2 || !jobsOnce : state.jobs.length > 0) {
      return { variant, states: seen.size, violation: trace };
    }
    if (state.crashed && state.queued && !state.transaction && !state.waiting.length) recovered = true;
    for (const { event, next } of steps(state, variant)) queue.push({ state: next, trace: [...trace, event] });
  }
  assert.ok(recovered, "No successful completion after a crash was reachable");
  return { variant, states: seen.size, violation: null };
}

const controls = [explore("skip receipts"), explore("repeat jobs")];
for (const control of controls) {
  assert.ok(control.violation);
  console.log(control.variant, control.violation.join(" -> "));
}
const checked = explore("guarded");
assert.equal(checked.violation, null);
console.log("Completion model checked", checked.states, "reachable states");
await mkdir("evidence", { recursive: true });
await writeFile("evidence/completion.json", JSON.stringify({
  commit: process.env.COMMIT, bounds: { callers: 2, receipts: 2, cases: 2, crashes: 1, retries: 1 },
  controls, checked,
}, null, 2));
