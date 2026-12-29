import { useLayoutEffect, useRef } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { ArrowLeft, ArrowRight, History, ListFilter, X } from "lucide-react";
import type { Page } from "../access/api";
import { DateTime } from "../access/audit";
import { Choice, Warning } from "../access/forms";
import { Link, navigate, useWorkspace } from "../access/workspace";
import { states, type Run } from "./data";
import { Revision, Scans, Status, Upload, Visuals } from "./summary";

const options = [
  { value: "all", label: "All statuses" },
  ...Object.entries(states).map(([value, label]) => ({ value, label })),
];

function filtersUrl(path: string, params: URLSearchParams) {
  return params.size ? `${path}?${params}` : path;
}

function Filters({ path, params }: { path: string; params: URLSearchParams }) {
  const { refresh } = useWorkspace();
  return (
    <form className="run-filters" aria-label="Filter runs" onSubmit={(event) => {
      event.preventDefault();
      const { branch, sha, status } = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
      const query = new URLSearchParams();
      if (branch) query.set("branch", branch);
      if (sha) query.set("sha", sha.toLowerCase());
      if (status !== "all") query.set("status", status);
      const href = filtersUrl(path, query);
      if (href === location.pathname + location.search) refresh();
      else navigate(href);
    }}>
      <Field name="branch">
        <FieldLabel>Branch</FieldLabel>
        <Input defaultValue={params.get("branch") ?? ""} placeholder="All branches" spellCheck={false} autoCapitalize="none" />
      </Field>
      <Field name="sha">
        <FieldLabel>Commit SHA</FieldLabel>
        <Input defaultValue={params.get("sha") ?? ""} pattern="[0-9a-fA-F]{1,64}"
          placeholder="Full or partial" spellCheck={false} autoCapitalize="none" />
        <FieldError>Use up to 64 hexadecimal characters.</FieldError>
      </Field>
      <Choice label="Status" name="status" items={options}
        initial={options.find(item => item.value === params.get("status"))?.value ?? "all"} />
      <Button className="primary" type="submit"><ListFilter />Apply filters</Button>
    </form>
  );
}

function Row({ run }: { run: Run }) {
  return (
    <li className="run-row">
      <div className="suite">
        <Link href={`/runs/${run.id}`} label={`${run.suite} · ${run.branch} · ${run.sha.slice(0, 8)} · ${run.id.slice(0, 8)}`}>
          {run.suite}
        </Link>
        <span>{run.producer}</span>
        <DateTime iso={run.createdAt} />
      </div>
      <Revision run={run} />
      <div className="run-state"><Status run={run} /><Upload run={run} /></div>
      <Visuals run={run} />
      <Scans run={run} />
      <ArrowRight />
    </li>
  );
}

export function RunHistory({ page }: { page: Extract<Page, { kind: "project" }> }) {
  const { project, search, history } = page;
  const path = `/projects/${project.id}`;
  const params = new URLSearchParams(search);
  const older = params.has("cursor");
  params.delete("cursor");
  const newest = filtersUrl(path, params);
  if (history?.nextCursor) params.set("cursor", history.nextCursor);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(search);
  useLayoutEffect(() => {
    if (previous.current !== search) heading.current?.focus();
    previous.current = search;
  }, [search]);

  return (
    <section className="run-history" aria-labelledby="history">
      <div className="line">
        <h2 id="history" ref={heading} tabIndex={-1}>Run history</h2>
        {(newest !== path || !history) && <Link className="clear-filters" href={path}><X />Clear filters</Link>}
      </div>
      <Filters key={search} path={path} params={params} />
      {!history ? <Warning>These filters or the page link are invalid. Clear the filters and try again.</Warning>
        : history.runs.length ? (
          <>
            <div className="columns run-columns" aria-hidden="true">
              <span>Suite / source</span><span>Revision</span><span>Status</span><span>Visuals</span><span>Accessibility</span>
            </div>
            <ol className="run-list" aria-label="Runs, newest first">
              {history.runs.map(run => <Row key={run.id} run={run} />)}
            </ol>
          </>
        ) : (
          <div className="empty" role="status">
            <History />
            <h3>{search ? "No runs match these filters" : "No runs yet"}</h3>
            <p>{search ? "Try another branch, commit or status." : "Runs will appear here when the first upload starts."}</p>
          </div>
        )}
      <div className="line run-pages">
        {older && <Link className="secondary" href={newest}><ArrowLeft />Newest runs</Link>}
        {history?.nextCursor && <Link className="secondary older" href={filtersUrl(path, params)}>Older runs<ArrowRight /></Link>}
      </div>
    </section>
  );
}
