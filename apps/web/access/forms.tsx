import { useContext, useState, type ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";
import {
  AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription,
  AlertDialogTitle, AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { AlertCircle, Check, ChevronDown } from "lucide-react";
import { message, RequestError } from "./api";
import { useWorkspace, Workspace } from "./workspace";

export function Warning({ children }: { children: ReactNode }) {
  return <p className="warning" role="alert"><AlertCircle />{children}</p>;
}

export function NameField({ label, placeholder }: { label: string; placeholder?: string }) {
  return (
    <Field name="name">
      <FieldLabel>{label}</FieldLabel>
      <Input required pattern=".*\S.*" maxLength={100} placeholder={placeholder} autoComplete="off" />
      <FieldError>Enter a name.</FieldError>
    </Field>
  );
}

export function EmailField({ login = false }: { login?: boolean }) {
  return (
    <Field name="email">
      <FieldLabel>Email</FieldLabel>
      <Input type="email" placeholder="you@company.com" required autoComplete={login ? "username" : "off"} />
      <FieldError>Enter a valid email address.</FieldError>
    </Field>
  );
}

export function Choice({ name, label, items, initial }: {
  name: string; label: string; items: { value: string; label: string }[]; initial?: string;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select name={name} items={items} required defaultValue={initial} placeholder="Choose…">
        <SelectTrigger><SelectValue /><ChevronDown /></SelectTrigger>
        <SelectContent sideOffset={5}>
          {items.map((item) => (
            <SelectItem value={item.value} key={item.value}>
              {item.label}<SelectItemIndicator><Check /></SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError>Choose an option.</FieldError>
    </Field>
  );
}

type FormProps = {
  children: ReactNode;
  submit: string;
  save: (values: Record<string, string>) => Promise<void>;
  confirm?: string;
};

export function Form({ children, submit, save, confirm, cancel }: FormProps & { cancel?: ReactNode }) {
  const session = useContext(Workspace);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
      setBusy(true);
      setError("");
      try {
        await save(values);
      } catch (error) {
        if (needsRefresh(error)) session?.refresh();
        setError(message(error));
      } finally {
        setBusy(false);
      }
    }}>
      {children}
      {error && <Warning>{error}</Warning>}
      <div className="actions">
        {cancel}
        <Button type="submit" className="primary" data-agent-confirm={confirm}
          disabled={busy} focusableWhenDisabled aria-busy={busy || undefined}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

export function Editor({ title, trigger, label, save, ...props }: FormProps & {
  title: string; trigger: ReactNode; label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger aria-label={label} className={label ? "secondary" : "primary"}>{trigger}</DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <Form {...props} cancel={<DialogClose>Cancel</DialogClose>} save={async (values) => {
          await save(values);
          setOpen(false);
        }} />
      </DialogContent>
    </Dialog>
  );
}

function needsRefresh(error: unknown) {
  return error instanceof RequestError && [401, 403, 404].includes(error.status);
}

export function Confirm({ action, label, description, save }: {
  action: string; label: string; description: string; save: () => Promise<void>;
}) {
  const { refresh } = useWorkspace();
  return (
    <AlertDialog>
      <AlertDialogTrigger className="danger" aria-label={label}>{action}</AlertDialogTrigger>
      <AlertDialogBackdrop />
      <AlertDialogContent>
        <AlertDialogTitle>{label}?</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        <div className="actions">
          <AlertDialogClose>Cancel</AlertDialogClose>
          <AlertDialogClose value="confirm" data-agent-confirm={label} className="destructive"
            action={async () => {
              try {
                await save();
              } catch (error) {
                if (needsRefresh(error)) refresh();
                throw error;
              }
            }}
            render={(props, state) => (
              <>
                {state.error != null && <Warning>{message(state.error)}</Warning>}
                <button {...props}>Confirm {action.toLowerCase()}</button>
              </>
            )}
          />
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
