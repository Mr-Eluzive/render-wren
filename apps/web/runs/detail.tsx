import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Accessibility, ArrowLeft, Camera, CircleAlert, Image, Package } from "lucide-react";
import type { components } from "@renderwren/sdk";
import type { Page } from "../access/api";
import { DateTime } from "../access/audit";
import { Warning } from "../access/forms";
import { Link, useWorkspace } from "../access/workspace";
import { runSnapshot, type Case, type Run } from "./data";
import { Revision, Scans, Status, Upload, Visuals } from "./summary";

type Detail = Extract<Page, { kind: "run" }>;

function useProgress(initial: Detail["snapshot"]) {
  const { api, refresh } = useWorkspace();
  const recheck = useEffectEvent(() => refresh());
  const [update, setUpdate] = useState<{ initial: typeof initial; run: Run }>();
  useEffect(() => {
    let current = initial;
    if (current.run.state === "failed" || current.run.state === "complete") return;
    const controller = new AbortController();
    let timer = window.setTimeout(poll, current.delay);
    async function poll() {
      const { run, etag } = current;
      try {
        const { data, response } = await api.GET("/api/v1/runs/{r}", {
          params: { path: { r: run.id } },
          headers: etag ? { "If-None-Match": etag } : {},
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!data && response.status !== 304) return recheck();
        current = runSnapshot(data ?? run, response);
        if (data) setUpdate({ initial, run: data });
        if (current.run.state !== "failed" && current.run.state !== "complete") {
          timer = window.setTimeout(poll, current.delay);
        }
      } catch {
        if (!controller.signal.aborted) recheck();
      }
    }
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, initial]);
  return update?.initial === initial ? update.run : initial.run;
}

function RunSummary({ run }: { run: Run }) {
  return (
    <>
      <Link className="back" href={`/projects/${run.projectId}`}><ArrowLeft />Run history</Link>
      <div className="heading run-heading">
        <h1>{run.suite}</h1>
        <Status run={run} />
      </div>
      <div className="run-meta">
        <Revision run={run} full />
        <span><Package />{run.producer}</span>
        <DateTime iso={run.createdAt} />
      </div>
      <dl className="run-summary" aria-live="polite">
        <div>
          <dt>Uploads</dt>
          <dd><Upload run={run} /></dd>
        </div>
        <div>
          <dt>Visuals</dt>
          <dd>
            <Visuals run={run} />
            <span>{run.progress.completed} / {run.progress.total} compared</span>
          </dd>
        </div>
        <div>
          <dt>Accessibility</dt>
          <dd><Scans run={run} /></dd>
        </div>
      </dl>
    </>
  );
}

function Findings({ findings, title }: { findings: components["schemas"]["Findings"]; title: string }) {
  if (!findings.length) return null;
  return (
    <section className="findings">
      <h4>{title} · {findings.length}</h4>
      <ul>
          {findings.map(({ rule, target, impact, help }, index) => (
            <li key={index}>
            <strong>{rule}</strong> · {impact ? `${impact} impact` : "Impact unknown"}
            <p>{help}</p>
            <code>{target.join(" → ")}</code>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Scan({ scan }: { scan: components["schemas"]["Scan"] }) {
  return (
    <section className="scan">
      <h3><Accessibility />Accessibility scan</h3>
      {scan.status === "failed" ? <Warning>Scan failed: {scan.error}</Warning> : (
        <>
          {!scan.issues.length && <p>No definite issues reported.</p>}
          <Findings title="Issues" findings={scan.issues} />
          <Findings title="Incomplete checks" findings={scan.incomplete} />
        </>
      )}
    </section>
  );
}

function Screenshot({ run, item }: { run: Run; item: Extract<Case, { status: "captured" }> }) {
  const [failed, setFailed] = useState(false);
  if (run.state === "uploading") return <p className="awaiting">Screenshots will be available when the upload finishes.</p>;
  if (failed) return (
    <div className="awaiting">
      <Warning>Screenshot unavailable.</Warning>
      <Button className="secondary" onClick={() => setFailed(false)}>Retry screenshot</Button>
    </div>
  );
  return (
    <div className="screenshot">
      <img src={`/api/v1/runs/${run.id}/artifacts/${item.image.sha256}`}
        alt={`Screenshot of ${item.id}, ${item.mode}, ${item.viewport}`} onError={() => setFailed(true)} />
    </div>
  );
}

function CaseDetail({ item, run }: { item: Case; run: Run }) {
  return (
    <>
      <h2>{item.id}</h2>
      <p>{item.mode} · {item.viewport}</p>
      {item.status === "failed" ? <Warning>Capture failed: {item.error}</Warning> : (
        <>
          <Screenshot key={item.image.sha256} run={run} item={item} />
          <Scan scan={item.scan} />
        </>
      )}
    </>
  );
}

function CaseStatus({ item }: { item: Case }) {
  if (item.status === "failed") return <span className="problem">Capture failed</span>;
  if (item.scan.status === "failed") return <span className="problem">Scan failed</span>;
  const issues = item.scan.issues.length;
  if (issues) return <span className="problem">{issues} {issues === 1 ? "issue" : "issues"}</span>;
  if (item.scan.incomplete.length) return <span>Incomplete checks</span>;
  return null;
}

function CaseList({ cases, selected, run }: { cases: Case[]; selected?: Case; run: Run }) {
  return (
    <section className="cases">
      <h2>Cases <span>{cases.length}</span></h2>
      <ul>
        {cases.map(item => {
          const query = new URLSearchParams({ case: item.id, mode: item.mode, viewport: item.viewport });
          const Icon = item.status === "failed" ? CircleAlert : Image;
          return (
            <li key={query.toString()}>
              <Link href={`/runs/${run.id}?${query}`} active={item === selected}>
                <Icon />
                <div>
                  <span>{item.id}</span>
                  <span>{item.mode} · {item.viewport}</span>
                  <CaseStatus item={item} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function RunDetail({ page }: { page: Detail }) {
  const { cases, snapshot, search } = page;
  const run = useProgress(snapshot);
  const params = new URLSearchParams(search);
  const selected = params.has("case") ? cases.find(item =>
    item.id === params.get("case") && item.mode === params.get("mode") && item.viewport === params.get("viewport")
  ) : cases[0];
  const previous = useRef(search);
  const detail = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (previous.current !== search) detail.current?.focus();
    previous.current = search;
  }, [search]);

  return (
    <>
      <RunSummary run={run} />
      {cases.length ? (
        <div className="case-browser">
          <CaseList cases={cases} selected={selected} run={run} />
          <section className="case-detail" ref={detail} tabIndex={-1} aria-label="Case details">
            {selected ? <CaseDetail item={selected} run={run} /> : <Warning>Case unavailable. Choose a case from the list.</Warning>}
          </section>
        </div>
      ) : <div className="empty"><Camera /><h2>No cases in this run</h2></div>}
    </>
  );
}
