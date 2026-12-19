import { use, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Icon } from "./Icon";

type ButtonVariant = "primary" | "secondary" | "disabled" | "icon-only";

export function SaveButton({ variant }: { variant: ButtonVariant }) {
  const [saved, setSaved] = useState(false);
  const toggle = () => setSaved(!saved);
  if (variant === "icon-only") {
    return (
      <Button
        className="action icon-only"
        aria-label="Save sighting"
        aria-pressed={saved}
        onClick={toggle}
      >
        <Icon name={saved ? "check" : "bookmark"} size={22} />
      </Button>
    );
  }
  return (
    <Button className={`action ${variant}`} disabled={variant === "disabled"} onClick={toggle}>
      <Icon name={saved ? "check" : "bookmark"} />
      {saved ? "Remove sighting" : "Save sighting"}
    </Button>
  );
}

type InputVariant = "empty" | "filled" | "invalid" | "read-only";

export function SpeciesInput({ variant }: { variant: InputVariant }) {
  const [invalid, setInvalid] = useState(variant === "invalid");
  const readOnly = variant === "read-only";
  return (
    <Field name="species" invalid={invalid || undefined}>
      <FieldLabel>Species</FieldLabel>
      <Input
        placeholder="Enter a species name"
        defaultValue={readOnly || variant === "filled" ? "Carolina Wren" : ""}
        readOnly={readOnly}
        onValueChange={(value) => setInvalid(!value.trim())}
      />
      {invalid ? (
        <FieldError match>Enter a species name.</FieldError>
      ) : (
        <FieldDescription>
          {readOnly ? "This entry is read only." : "Use the common or scientific name."}
        </FieldDescription>
      )}
    </Field>
  );
}

type DialogProps = {
  variant: "closed" | "open" | "incomplete" | "populated";
  embedded: boolean;
  waitForPlay: boolean;
  onOpened: () => void;
};

export function SightingDialog({ variant, embedded, waitForPlay, onOpened }: DialogProps) {
  const [missing, setMissing] = useState(variant === "incomplete");
  const [saved, setSaved] = useState(false);
  return (
    <Dialog
      defaultOpen={variant !== "closed" && !waitForPlay}
      modal={embedded ? "trap-focus" : true}
      onOpenChange={(open, details) => {
        if (open) onOpened();
        setSaved(details.returnValue === "save");
      }}
    >
      <div className="record">
        <DialogTrigger className="action"><Icon name="plus" />Record sighting</DialogTrigger>
        {saved && <p role="status">Sighting recorded.</p>}
      </div>
      <DialogBackdrop className="shade" />
      <DialogContent className="dialog" inline={embedded} initialFocus="content">
        <DialogTitle>Record sighting</DialogTitle>
        <DialogDescription>Where did you see the bird?</DialogDescription>
        <form method="dialog">
          <Field name="species">
            <FieldLabel>Species</FieldLabel>
            <Input required placeholder="Enter a species name"
              defaultValue={variant === "incomplete" || variant === "populated" ? "Carolina Wren" : ""} />
            <FieldError>Enter a species name.</FieldError>
          </Field>
          <Field name="location" invalid={missing || undefined}>
            <FieldLabel>Location</FieldLabel>
            <Input required placeholder="Enter a location" onValueChange={() => setMissing(false)}
              defaultValue={variant === "populated" ? "Asheville, NC" : ""} />
            <FieldError>Enter the location.</FieldError>
          </Field>
          <div className="actions">
            <DialogClose className="action secondary">Cancel</DialogClose>
            <Button className="action" type="submit" value="save">Save sighting</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Journal = "loading" | "error" | string[];

const journals = {
  loading: Promise.resolve("loading"),
  ready: Promise.resolve(["Carolina Wren", "Eastern Bluebird", "House Finch"]),
  empty: Promise.resolve([]),
  error: Promise.resolve("error"),
} satisfies Record<string, Promise<Journal>>;

function describeJournal(data: Journal) {
  if (data === "loading") {
    return { icon: "clock", title: "Loading sightings", detail: "Reading the field journal…" } as const;
  }
  if (data === "error") {
    return { icon: "error", title: "Could not load sightings", detail: "The field journal is unavailable." } as const;
  }
  return data.length
    ? { icon: "check", title: `${data.length} sightings`, detail: data.join(", ") } as const
    : { icon: "empty", title: "No sightings yet", detail: "Record a bird to start your field journal." } as const;
}

export function StatusPanel({ variant }: { variant: keyof typeof journals }) {
  const report = describeJournal(use<Journal>(journals[variant]));
  return (
    <div role="status" className={`report ${variant}`}>
      <Icon name={report.icon} size={26} />
      <div>
        <h2>{report.title}</h2>
        <p>{report.detail}</p>
      </div>
    </div>
  );
}
