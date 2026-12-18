# ADR 005 · Freeze a comparison and separate the two gates

**Confirmed gate policy, proposed mechanics** · R3–R6, R10

A branch name can outlive a force push. The last uploaded run can be newer than the commit under test. Avoid both as automatic references.

## Selection

At seal time, freeze a compatible approved reference, expected destination branch version and selection reason. Compare within project, suite and capture profile. Use the same approved commit on rerun or walk the submitted Git parent graph breadth first to the nearest approved ancestor. Prefer the branch's own accepted pointer among equally near matches. If distinct candidates still tie, history is truncated before a decision, or an existing branch head is unrelated, require an audited reviewer choice or reset. Never silently compare to the latest main run. Show that ancestry comes from the producer.

For a new suite with no history, mark all cases added and all violations new. A first run requires review. A new browser profile needs an explicit initial comparison. Do not mix axe versions silently. Require a reviewed rescan on ruleset changes. Reject an empty inventory by default.

## Review and CI

| Evidence | Default effect |
| --- | --- |
| Added, removed or changed case | Block until explicitly accepted. A request for changes remains blocking. |
| New serious or critical finding, including escalation across the threshold | Block until fixed in a subsequent run. Visual approval cannot waive it. |
| New minor or moderate finding, unchanged issue or verified resolution | Display without blocking. Preserve history. |
| Failed capture, missing scan, incomplete inventory, invalid reference or exhausted job | No clean verdict. Explain recovery and prevent promotion. |

Compare decoded RGBA pixels exactly in v1. A dimension change counts as changed. Keep before, after, diff, changed pixel count and dimensions. Detect removals only from a successfully enumerated full suite. Match findings by case, rule and normalized node target. Store impact separately so escalation is detectable. Selector churn may look like a new issue. Show raw evidence. A removed case is retired, never marked fixed.

The run verdict reads the frozen comparison and latest decisions. Append review events with actor, reason and expected revision. A reviewer explicitly promotes a complete passing trusted run. Lock the target branch row and advance it only if its version still matches and the commit descends from the current head or a reset was explicitly authorized. An absent row uses a unique insert. A stale promotion returns 409 and requires fresh comparison. A feature approval never advances main.

A scratch SQLite replay started two approvals at version 1. An unconditional update let the delayed writer replace the first. Adding WHERE version = 1 changed zero rows for the delayed writer. This checks the update predicate only. Test concurrent PostgreSQL transactions and initial inserts before delivery.

A blocked CLI job exits with a link. After approval, poll that run again to refresh CI without recapture. A repaired accessibility failure needs new evidence. For an initially inaccessible project, serious findings must be fixed before the first promotion under this policy.
