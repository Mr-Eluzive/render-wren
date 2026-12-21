import { useState } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { PasswordInput, PasswordInputControl, PasswordInputToggle } from "@ui-sdk/react/password-input";
import { Eye, EyeOff } from "lucide-react";
import { guest, request, RequestError } from "./api";
import { EmailField, Form } from "./forms";
import { Link } from "./workspace";
import mark from "./mark.svg";

export function Brand() {
  return <span className="brand"><img src={mark} alt="" width="39" />RenderWren</span>;
}

function Password({ invite }: { invite: boolean }) {
  return (
    <Field name="password">
      <FieldLabel>{invite ? "New password" : "Password"}</FieldLabel>
      <PasswordInput autoComplete={invite ? "new-password" : "current-password"} required>
        <PasswordInputControl pattern={invite ? ".{12,128}" : undefined} />
        <PasswordInputToggle aria-label="Show password">
          {(state) => state.visible ? <EyeOff /> : <Eye />}
        </PasswordInputToggle>
      </PasswordInput>
      {invite && <FieldDescription>Use 12 to 128 characters.</FieldDescription>}
      <FieldError>{invite ? "Check your password length." : "Enter your password."}</FieldError>
    </Field>
  );
}

export function SignIn({ refresh }: { refresh: () => void }) {
  const [accepted, setAccepted] = useState(false);
  const invite = location.pathname === "/accept";
  return (
    <main className="entrance">
      <div className="book">
        <div className="illustration" aria-hidden="true" />
        <section>
          <Brand />
          <h1>{invite ? "Accept invitation" : "Sign in"}</h1>
          {accepted && !invite && <p role="status">Account created. Sign in with your invited email and new password.</p>}
          <Form key={String(invite)} submit={invite ? "Create account" : "Sign in"} save={async ({ email, password, secret }) => {
            if (invite) {
              await request(guest.POST("/api/v1/invitations/accept", { body: { secret: secret.trim(), password } }));
              history.replaceState(null, "", "/");
              setAccepted(true);
              return;
            }
            try {
              await request(guest.POST("/api/v1/session", { body: { email: email.trim().toLowerCase(), password } }));
              refresh();
            } catch (error) {
              if (error instanceof RequestError && error.status === 401) {
                throw new RequestError(401, "Check your email and password and try again.");
              }
              throw error;
            }
          }}>
            {invite ? (
              <Field name="secret" data-agent-secret>
                <FieldLabel>Invitation code</FieldLabel>
                <PasswordInput required autoComplete="off">
                  <PasswordInputControl placeholder="Paste your code" />
                </PasswordInput>
                <FieldError>Enter the code from your operator.</FieldError>
              </Field>
            ) : <EmailField login />}
            <Password invite={invite} />
          </Form>
          <p className="alternate">
            {invite ? "Already a member? " : "Have an invitation? "}
            <Link href={invite ? "/" : "/accept"}>{invite ? "Sign in" : "Accept invitation"}</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
