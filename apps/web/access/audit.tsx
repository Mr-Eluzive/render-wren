import type { Audit } from "./api";

export function DateTime({ iso }: { iso: string }) {
  return <time dateTime={iso}>{new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>;
}

export function AuditLog({ entries }: { entries: Audit[] }) {
  return (
    <>
      <h2>Audit log</h2>
      <p>Up to 100 recent events, newest first. Times are local to you.</p>
      {!entries.length && <p className="empty">No activity yet.</p>}
      <ol className="list">
        {entries.map(({ action, actor, target, at }) => (
          <li className="line" key={[at, actor, target, action].join(":")}>
            <div>
              <strong className="event">{action.replace(/[._-]/g, " ")}</strong> · {target}
              <p>{actor}</p>
            </div>
            <DateTime iso={at} />
          </li>
        ))}
      </ol>
    </>
  );
}
