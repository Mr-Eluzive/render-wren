import { KeyRound, Plus } from "lucide-react";
import { request, type Token } from "./api";
import { DateTime } from "./audit";
import { Confirm, Editor, NameField } from "./forms";
import { useWorkspace } from "./workspace";

export function Tokens({ tokens, projectId }: { tokens: Token[]; projectId?: string }) {
  const { api, refresh } = useWorkspace();
  const kind = projectId ? "project" : "personal";
  const hint = projectId
    ? "Store it in your CI secret manager."
    : "Store it in your client’s secure credential store.";
  return (
    <>
      <div className="heading">
        <h2>{projectId ? "Project tokens" : "Personal tokens"}</h2>
        <Editor title={`New ${kind} token`} trigger={<><Plus />New token</>} submit="Create token"
          confirm={`Issue a ${kind} token`}
          save={async ({ name }) => {
            const body = { name: name.trim() };
            const issued = projectId
              ? await request(api.POST("/api/v1/projects/{p}/tokens", { params: { path: { p: projectId } }, body }))
              : await request(api.POST("/api/v1/tokens", { body }));
            refresh({ label: `Token for ${issued.token.name}`, secret: issued.secret, hint });
          }}>
          <p>Tokens expire after 30 days. You’ll see the secret only once.</p>
          <NameField label="Token name" placeholder={projectId ? "CI pipeline" : "Local client"} />
        </Editor>
      </div>
      <p>{projectId
        ? "Use these credentials for CI in this project. They can’t open the project or manage access."
        : "Give an API client read access to your projects. Your current grants apply to every request."}</p>
      {!tokens.length && <p className="empty">No {kind} tokens yet.</p>}
      <ul className="list">
        {tokens.map(({ id, name, expiresAt }) => (
          <li className="line" key={id}>
            <div>
              <strong><KeyRound />{name}</strong>
              <p>Token ID <code>{id}</code></p>
              <p>{Date.parse(expiresAt) > Date.now() ? "Expires" : "Expired"} <DateTime iso={expiresAt} /></p>
            </div>
            <div className="actions">
              {projectId && (
                <Confirm action="Rotate" label={`Rotate ${name}`}
                  description="The old token will stop working immediately. Copy the replacement into your CI configuration."
                  save={async () => {
                    const { secret } = await request(api.POST("/api/v1/projects/{p}/tokens/{id}/rotate", {
                      params: { path: { p: projectId, id } },
                    }));
                    refresh({ label: `Replacement token for ${name}`, secret, hint });
                  }}
                />
              )}
              <Confirm action="Revoke" label={`Revoke ${name}`}
                description="Any client using this token will lose access immediately. This can’t be undone."
                save={async () => {
                  if (projectId) {
                    await request(api.DELETE("/api/v1/projects/{p}/tokens/{id}", { params: { path: { p: projectId, id } } }));
                  } else {
                    await request(api.DELETE("/api/v1/tokens/{id}", { params: { path: { id } } }));
                  }
                  refresh(`Revoked ${name}.`);
                }} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Account({ tokens }: { tokens: Token[] }) {
  const { user } = useWorkspace();
  return (
    <>
      <h1>Account</h1>
      <p className="identity">{user.email} · {user.operator ? "Operator" : "Member"}</p>
      <Tokens tokens={tokens} />
    </>
  );
}
