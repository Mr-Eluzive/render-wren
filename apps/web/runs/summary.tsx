import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { CircleAlert, Clock3, CloudUpload, GitBranch, GitCommitHorizontal } from "lucide-react";
import { states, type Run } from "./data";

export function Status({ run }: { run: Run }) {
  const Icon = run.state === "uploading" ? CloudUpload : run.state === "failed" ? CircleAlert : Clock3;
  return <span className="tag run-status" data-state={run.state}><Icon />{states[run.state]}</span>;
}

export function Revision({ run, full = false }: { run: Run; full?: boolean }) {
  return (
    <div className="revision">
      <span><GitBranch />{run.branch}</span>
      <span><GitCommitHorizontal /><code title={run.sha}>{full ? run.sha : run.sha.slice(0, 8)}</code></span>
    </div>
  );
}

export function Upload({ run }: { run: Run }) {
  const { received, total } = run.upload;
  const unit = total === 1 ? "PNG" : "PNGs";
  return (
    <div className="upload">
      {total ? `${received} / ${total} ${unit}` : "No PNGs"}
      {run.state === "uploading" && total > 0 && (
        <Progress aria-label={`PNG upload for ${run.suite}`} value={received} max={total}
          getValueLabel={() => `${received} of ${total} ${unit}`}>
          <ProgressTrack><ProgressIndicator /></ProgressTrack>
        </Progress>
      )}
    </div>
  );
}

export function Visuals({ run }: { run: Run }) {
  const { progress, counts, failedCaptures, state } = run;
  return (
    <div className="visuals">
      <span>{progress.total - failedCaptures} / {progress.total} captured</span>
      {failedCaptures > 0 && <span className="problem">{failedCaptures} failed {failedCaptures === 1 ? "capture" : "captures"}</span>}
      {state === "complete"
        ? <span>{counts.added} added · {counts.changed} changed · {counts.removed} removed</span>
        : <span>{state === "failed" ? "Comparison failed" : "Comparison pending"}</span>}
    </div>
  );
}

export function Scans({ run }: { run: Run }) {
  const scanned = run.progress.total - run.failedCaptures - run.failedScans;
  const { issues } = run.counts;
  return (
    <div className="scans">
      <span className={issues ? "problem" : undefined}>
        {scanned ? `${issues} ${issues === 1 ? "issue" : "issues"}` : "No results"}
      </span>
      <span>{scanned} {scanned === 1 ? "scan" : "scans"} completed</span>
      {run.failedScans > 0 && <span className="problem">{run.failedScans} failed {run.failedScans === 1 ? "scan" : "scans"}</span>}
    </div>
  );
}
