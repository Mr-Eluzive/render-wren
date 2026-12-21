import { ArrowLeft, Plus, UserRound, Users } from "lucide-react";
import { request, type Directory, type Grant, type Page, type Role } from "./api";
import { AuditLog } from "./audit";
import { Choice, Confirm, Editor } from "./forms";
import { RoleTag } from "./projects";
import { Tokens } from "./tokens";
import { Link, useWorkspace } from "./workspace";

const roles = [
  { value: "viewer", label: "Viewer" },
  { value: "reviewer", label: "Reviewer" },
  { value: "maintainer", label: "Maintainer" },
] satisfies { value: Role; label: string }[];

function RoleChoice({ initial = "viewer" }: { initial?: Role }) {
  return (
    <>
      <Choice label="Role" name="role" items={roles} initial={initial} />
      <p>Viewers can read. Reviewers can also decide on changes. Maintainers can also manage access and tokens.</p>
    </>
  );
}

function Grants({ p, grants, directory }: { p: string; grants: Grant[]; directory: Directory }) {
  const { api, refresh } = useWorkspace();
  const assigned = new Set(grants.map((grant) => grant.id));
  const candidates = [
    ...directory.users.filter((u) => u.active).map((u) => ({ value: u.id, label: u.email, kind: "user" as const })),
    ...directory.teams.map((t) => ({ value: t.id, label: `${t.name} (team)`, kind: "team" as const })),
  ].filter((item) => !assigned.has(item.value));

  async function assign(kind: Grant["kind"], id: string, value: string) {
    const role = roles.find((item) => item.value === value)!.value;
    await request(api.PUT("/api/v1/projects/{p}/grants/{kind}/{id}", { params: { path: { p, kind, id } }, body: { role } }));
    refresh("Project access updated.");
  }

  return (
    <>
      <div className="heading">
        <h2>Project access</h2>
        {candidates.length > 0 && (
          <Editor title="Grant access" trigger={<><Plus />Add grant</>} submit="Grant access"
            confirm="Grant access to this project"
            save={async ({ target, role }) => {
              const candidate = candidates.find((option) => option.value === target)!;
              await assign(candidate.kind, target, role);
            }}>
            <Choice name="target" label="Person or team" items={candidates} />
            <RoleChoice />
          </Editor>
        )}
      </div>
      <p>Each person gets the highest role granted directly or through a team.</p>
      {!candidates.length && <p>Ask an operator to invite more people or create a team.</p>}
      <ul className="list">
        {grants.map(({ kind, id, name, role }) => (
          <li key={`${kind}:${id}`} className="line">
            <div>
              <strong>{kind === "user" ? <UserRound /> : <Users />}{name}</strong>
              <p>{kind === "user" ? "Direct grant" : "Team grant"}</p>
            </div>
            <div className="actions">
              <RoleTag role={role} />
              <Editor title={`Change role for ${name}`} trigger="Edit" label={`Edit ${name}`}
                submit="Save role" confirm={`Change the role for ${name}`} save={({ role }) => assign(kind, id, role)}>
                <RoleChoice initial={role} />
              </Editor>
              <Confirm action="Remove" label={`Remove grant for ${name}`}
                description="Anyone relying on this grant will lose that access. Other grants still apply."
                save={async () => {
                  await request(api.DELETE("/api/v1/projects/{p}/grants/{kind}/{id}", { params: { path: { p, kind, id } } }));
                  refresh(`Removed the grant for ${name}.`);
                }} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Settings({ page }: { page: Extract<Page, { kind: "settings" }> }) {
  const { project, settings, directory, path } = page;
  const base = `/projects/${project.id}/settings`;
  return (
    <>
      <Link href={`/projects/${project.id}`} className="back"><ArrowLeft />{project.name}</Link>
      <h1>Project settings</h1>
      <nav className="sections" aria-label="Project settings">
        <Link href={base}>Access</Link>
        <Link href={`${base}/tokens`}>Tokens</Link>
        <Link href={`${base}/audit`}>Audit log</Link>
      </nav>
      {directory ? <Grants p={project.id} grants={settings.grants} directory={directory} /> :
        path.endsWith("/tokens") ? <Tokens projectId={project.id} tokens={settings.tokens} /> :
        <AuditLog entries={settings.audit} />}
    </>
  );
}
