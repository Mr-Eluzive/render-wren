import { useState } from "react";
import { Plus, UserPlus, Users } from "lucide-react";
import { request, type Directory, type Page, type User } from "./api";
import { Choice, Confirm, Editor, EmailField, Form, NameField } from "./forms";
import { AuditLog } from "./audit";
import { Link, navigate, useWorkspace } from "./workspace";

function Accounts({ users }: { users: User[] }) {
  const { api, user, refresh } = useWorkspace();
  return (
    <>
      <div className="heading">
        <h2>Accounts</h2>
        <Editor title="Invite a user" trigger={<><UserPlus />Invite user</>} submit="Create invitation"
          confirm="Create a single-use account invitation"
          save={async ({ email }) => {
            const { secret } = await request(api.POST("/api/v1/invitations", { body: { email: email.trim().toLowerCase() } }));
            refresh({
              label: "Invitation code", secret,
              hint: `Share it privately with ${email}. They have 24 hours to choose “Accept invitation” on the sign-in page and use this code once.`,
            });
          }}>
          <p>RenderWren creates a code for you to share privately. It won’t send email.</p>
          <EmailField />
        </Editor>
      </div>
      <ul className="list">
        {users.map((person) => {
          const action = person.active ? "Disable" : "Enable";
          return (
            <li className="line" key={person.id}>
              <div>
                <strong>{person.email}{person.id === user.id && " (you)"}</strong>
                <p>{person.operator ? "Operator" : "Member"} · {person.active ? "Active" : "Disabled"}</p>
              </div>
              {person.id !== user.id && (
                <Confirm action={action} label={`${action} ${person.email}`}
                  description={person.active
                    ? "This ends all sessions and revokes personal tokens. Existing team memberships and project grants will remain."
                    : "This restores sign-in and access through existing grants and team memberships."}
                  save={async () => {
                    await request(api.PATCH("/api/v1/users/{u}", {
                      params: { path: { u: person.id } }, body: { active: !person.active },
                    }));
                    refresh(`${person.email} ${person.active ? "disabled" : "enabled"}.`);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function userOptions(users: User[]) {
  return users.filter((u) => u.active).map((u) => ({ value: u.id, label: u.email }));
}

function Teams({ users, teams }: Directory) {
  const { api, refresh } = useWorkspace();
  return (
    <>
      <div className="heading">
        <h2>Teams</h2>
        <Editor title="Create a team" trigger={<><Plus />New team</>} submit="Create team"
          save={async ({ name }) => {
            const team = await request(api.POST("/api/v1/teams", { body: { name: name.trim() } }));
            refresh(`Created ${team.name}.`);
          }}>
          <NameField label="Team name" />
        </Editor>
      </div>
      {!teams.length && <p className="empty">Create a team to give several people the same project access.</p>}
      {teams.map((team) => {
        const members = users.filter((u) => team.memberIds.includes(u.id));
        const available = userOptions(users.filter((u) => !team.memberIds.includes(u.id)));
        return (
          <section className="panel" key={team.id}>
            <div className="line">
              <h3><Users />{team.name}</h3>
              {available.length > 0 && (
                <Editor title={`Add a member to ${team.name}`} trigger={<><UserPlus />Add member</>}
                  label={`Add member to ${team.name}`} submit="Add to team" confirm={`Add a member to ${team.name}`}
                  save={async ({ member }) => {
                    await request(api.PUT("/api/v1/teams/{t}/members/{u}", { params: { path: { t: team.id, u: member } } }));
                    refresh(`Member added to ${team.name}.`);
                  }}>
                  <p>This person will inherit the team’s project grants.</p>
                  <Choice name="member" label="Member" items={available} />
                </Editor>
              )}
            </div>
            {!members.length && <p>No members yet.</p>}
            <ul>
              {members.map(({ id, email, active }) => (
                <li className="line" key={id}>
                  <span>{email}{!active && " (disabled)"}</span>
                  <Confirm action="Remove" label={`Remove ${email} from ${team.name}`}
                    description="They’ll lose the project access they get through this team."
                    save={async () => {
                      await request(api.DELETE("/api/v1/teams/{t}/members/{u}", { params: { path: { t: team.id, u: id } } }));
                      refresh(`Removed ${email} from ${team.name}.`);
                    }} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function CreateProject({ users }: { users: User[] }) {
  const { user, api, refresh } = useWorkspace();
  const [revision, reset] = useState(0);
  return (
    <section className="panel narrow">
      <h2>New project</h2>
      <p>The first maintainer manages access and project tokens. Only people with a grant can open the project.</p>
      <Form key={revision} submit="Create project" confirm="Create a project and grant maintainer access"
        save={async ({ name, maintainerId }) => {
          const { id } = await request(api.POST("/api/v1/projects", { body: { name: name.trim(), maintainerId } }));
          if (maintainerId === user.id) navigate(`/projects/${id}`);
          else {
            reset(revision + 1);
            refresh(`Created ${name} for ${users.find((u) => u.id === maintainerId)?.email}.`);
          }
        }}>
        <NameField label="Project name" />
        <Choice name="maintainerId" label="Maintainer" items={userOptions(users)} initial={user.id} />
      </Form>
    </section>
  );
}

export function Administration({ page }: { page: Extract<Page, { kind: "admin" | "adminAudit" }> }) {
  return (
    <>
      <h1>Administration</h1>
      <nav className="sections" aria-label="Administration">
        <Link href="/admin">Accounts</Link>
        <Link href="/admin/teams">Teams</Link>
        <Link href="/admin/projects">Projects</Link>
        <Link href="/admin/audit">Audit log</Link>
      </nav>
      {page.kind === "adminAudit" ? <AuditLog entries={page.audit} /> :
        page.path === "/admin/teams" ? <Teams {...page.directory} /> :
        page.path === "/admin/projects" ? <CreateProject users={page.directory.users} /> :
        <Accounts users={page.directory.users} />}
    </>
  );
}
