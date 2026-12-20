import { createContext, useContext, type ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import type { Client, User } from "./api";

export type Notice = string | { label: string; secret: string; hint: string };

export const Workspace = createContext<{
  api: Client;
  user: User;
  refresh: (notice?: Notice) => void;
} | null>(null);

export function useWorkspace() {
  const workspace = useContext(Workspace);
  if (!workspace) throw new Error("Missing session");
  return workspace;
}

export function navigate(href: string, replace = false) {
  if (replace) history.replaceState(null, "", href);
  else history.pushState(null, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function Link({ href, children, className, label, active = location.pathname === href }: {
  href: string; children: ReactNode; className?: string; label?: string; active?: boolean;
}) {
  return (
    <Button
      render={<a href={href} />}
      aria-current={active ? "page" : undefined}
      aria-label={label}
      className={className}
      onClick={(event) => {
        if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </Button>
  );
}
