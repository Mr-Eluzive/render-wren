import { createClient, type components } from "@renderwren/sdk";
import { historyQuery, runSnapshot } from "../runs/data";

type Schema = components["schemas"];
export type User = Schema["User"];
export type Project = Schema["Project"];
export type Role = Schema["Role"];
export type Grant = Schema["Grant"];
export type Token = Schema["Token"];
export type Audit = Schema["Audit"];
export type Directory = Schema["Directory"];
export type Client = ReturnType<typeof createClient>;
export const guest = createClient("", {});

const errors: Record<string, string> = {
  LAST_MAINTAINER: "This would leave a project without an active maintainer. Assign another maintainer first.",
  INVALID_EMAIL: "Enter a valid email address.",
  INVALID_PASSWORD: "Use 12 to 128 characters and include at least one non-space character.",
  EMAIL_IN_USE: "An account already uses this email.",
  INVALID_INVITATION: "That code is invalid or expired. Ask the operator for a new invitation.",
  TEAM_EXISTS: "A team already uses this name.",
  PROJECT_EXISTS: "A project already uses this name.",
  RATE_LIMITED: "Too many attempts. Wait a minute before trying again.",
  BAD_REQUEST: "Check the details and try again.",
  INVALID_CSRF: "Your session changed. Check your account and try again.",
  NOT_FOUND: "This item is no longer available.",
};

export class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function request<T>(result: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const reply = await result;
  if (reply.response.ok) return reply.data as T;
  const error = reply.error as { code?: string; title?: string } | undefined;
  const message = errors[error?.code ?? ""] || error?.title || "The server couldn’t complete the request.";
  throw new RequestError(reply.response.status, message);
}

export function message(error: unknown) {
  return error instanceof RequestError ? error.message : "Couldn’t reach RenderWren. Check your connection and try again.";
}

async function loadPage(api: Client, path: string, search: string, user: User) {
  if (path === "/") {
    const { projects } = await request(api.GET("/api/v1/projects"));
    return { kind: "projects", projects } as const;
  }
  if (path === "/account") {
    const { tokens } = await request(api.GET("/api/v1/tokens"));
    return { kind: "account", tokens } as const;
  }
  if (path.startsWith("/admin") && user.operator) {
    if (path === "/admin/audit") {
      const { audit } = await request(api.GET("/api/v1/audit"));
      return { kind: "adminAudit", audit } as const;
    }
    if (path === "/admin" || path === "/admin/teams" || path === "/admin/projects") {
      const directory = await request(api.GET("/api/v1/directory"));
      return { kind: "admin", directory, path } as const;
    }
  }
  const run = /^\/runs\/([a-f0-9-]{36})$/i.exec(path);
  if (run) {
    const params = { path: { r: run[1] } };
    const summary = api.GET("/api/v1/runs/{r}", { params });
    const [data, { cases }] = await Promise.all([
      request(summary), request(api.GET("/api/v1/runs/{r}/cases", { params })),
    ]);
    return { kind: "run", snapshot: runSnapshot(data, (await summary).response), cases, search } as const;
  }
  const match = /^\/projects\/([a-f0-9-]{36})(\/settings(?:\/tokens|\/audit)?)?$/i.exec(path);
  if (match) {
    const params = { path: { p: match[1] } };
    if (!match[2]) {
      const query = historyQuery(search);
      const [project, history] = await Promise.all([
        request(api.GET("/api/v1/projects/{p}", { params })),
        query && request(api.GET("/api/v1/projects/{p}/runs", { params: { ...params, query } })).catch(error => {
          if (error instanceof RequestError && error.status === 400) return null;
          throw error;
        }),
      ]);
      return { kind: "project", project, history, search } as const;
    }
    const project = await request(api.GET("/api/v1/projects/{p}", { params }));
    const settings = await request(api.GET("/api/v1/projects/{p}/settings", { params }));
    const directory = match[2] === "/settings" ? await request(api.GET("/api/v1/directory")) : null;
    return { kind: "settings", project, settings, directory, path } as const;
  }
  throw new RequestError(404, "This page is unavailable.");
}

export async function load(path: string, search: string) {
  try {
    const { user, csrf } = await request(guest.GET("/api/v1/session"));
    const api = createClient("", { csrf });
    try {
      const page = await loadPage(api, path, search, user);
      return { kind: "ready", path, user, api, page } as const;
    } catch (error) {
      if (error instanceof RequestError && [404, 403].includes(error.status)) {
        return { kind: "ready", path, user, api, page: { kind: "unavailable", status: error.status } } as const;
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) return { kind: "guest" } as const;
    return { kind: "error", message: message(error) } as const;
  }
}

export type Screen = Awaited<ReturnType<typeof load>>;
export type Page = Extract<Screen, { kind: "ready" }>["page"];
