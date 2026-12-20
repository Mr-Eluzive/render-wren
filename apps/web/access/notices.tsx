import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Check, CheckCircle, Copy, X } from "lucide-react";
import type { Notice } from "./workspace";

export function Feedback({ notice, clear }: { notice: Notice; clear: () => void }) {
  const [copy, setCopy] = useState("Copy");
  if (typeof notice === "string") {
    return (
      <div className="notice">
        <CheckCircle /><span role="status">{notice}</span>
        <Button aria-label="Dismiss" onClick={clear}><X /></Button>
      </div>
    );
  }
  return (
    <Dialog defaultOpen dismissible={false} onOpenChangeComplete={(open) => { if (!open) clear(); }}>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>{notice.label}</DialogTitle>
        <DialogDescription>Copy this now. You won’t see it again. {notice.hint}</DialogDescription>
        <code data-agent-hidden>{notice.secret}</code>
        <div className="actions">
          <Button className="secondary" data-agent-hidden onClick={async () => {
            try {
              await navigator.clipboard.writeText(notice.secret);
              setCopy("Copied");
            } catch {
              setCopy("Select the text to copy");
            }
          }}>
            {copy === "Copied" ? <Check /> : <Copy />}<span aria-live="polite">{copy}</span>
          </Button>
          <DialogClose className="primary" data-agent-confirm="Dismiss the one-time secret">Done</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
