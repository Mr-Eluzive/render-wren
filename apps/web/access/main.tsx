import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createAgent } from "@ui-sdk/react/agent";
import { Button } from "@ui-sdk/react/button";
import { ArrowLeft, CircleUserRound, FolderClosed, LogOut, Settings2 } from "lucide-react";
import { Administration } from "./admin";
import { load, message, request, RequestError, type Page, type Screen } from "./api";
import { Brand, SignIn } from "./auth";
import { Warning } from "./forms";
import { Feedback } from "./notices";
import { ProjectDetail, Projects } from "./projects";
import { Settings } from "./settings";
import { Account } from "./tokens";
import { Link, navigate, type Notice, useWorkspace, Workspace } from "./workspace";
import "./style.css";

Object.assign(window, { agent: createAgent() });

function Masthead() {
  const { api, user, refresh } = useWorkspace();
  const [error, setError] = useState("");
  return (
    <header>
      <div className="masthead">
        <Link href="/"><Brand /></Link>
        <nav aria-label="Main">
          <Link href="/" active={location.pathname === "/" || location.pathname.startsWith("/projects/")}>
            <FolderClosed />My projects
          </Link>
          {user.operator && (
            <Link href="/admin" active={location.pathname.startsWith("/admin")}>
              <Settings2 />Administration
            </Link>
          )}
        </nav>
        <Link href="/account" className="account" label="Account">
          <CircleUserRound /><span title={user.email}>Account</span>
        </Link>
        <Button className="logout" aria-label="Sign out" onClick={async () => {
          try {
            await request(api.DELETE("/api/v1/session"));
            navigate("/", true);
          } catch (error) {
            if (error instanceof RequestError && error.status === 401) navigate("/", true);
            else {
              setError(message(error));
              refresh();
            }
          }
        }}>
          <LogOut /><span>Sign out</span>
        </Button>
      </div>
      {error && <Warning>{error}</Warning>}
    </header>
  );
}

function Content({ page }: { page: Page }) {
  switch (page.kind) {
    case "projects": return <Projects projects={page.projects} />;
    case "project": return <ProjectDetail project={page.project} />;
    case "settings": return <Settings page={page} />;
    case "admin":
    case "adminAudit": return <Administration page={page} />;
    case "account": return <Account tokens={page.tokens} />;
    case "unavailable": {
      const project = location.pathname.startsWith("/projects/");
      return (
        <>
          <h1>{project && page.status === 404 ? "Project unavailable" : "Page unavailable"}</h1>
          <p>{page.status === 403 ? "You don’t have permission to open this page." : "Check the link or ask for access."}</p>
          <Link className="back" href="/"><ArrowLeft />My projects</Link>
        </>
      );
    }
  }
}

function SignedIn({ screen, reload }: { screen: Extract<Screen, { kind: "ready" }>; reload: () => void }) {
  const [notice, setNotice] = useState<Notice>();
  const { user, api, page } = screen;
  return (
    <Workspace value={{ user, api, refresh: (notice) => { setNotice(notice); reload(); } }}>
      <Masthead />
      <main className="workspace">
        {notice && <Feedback notice={notice} clear={() => setNotice(undefined)} />}
        <Content page={page} />
      </main>
    </Workspace>
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>();
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const current = ++sequence.current;
    const next = await load(location.pathname);
    if (sequence.current === current) setScreen(next);
  }, []);

  useEffect(() => {
    const visit = () => {
      setScreen(undefined);
      window.scrollTo(0, 0);
      void reload();
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) visit(); };
    void reload();
    window.addEventListener("popstate", visit);
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener("popstate", visit);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("focus", reload);
    };
  }, [reload]);

  const kind = screen?.kind === "ready" ? screen.page.kind : screen?.kind;
  useEffect(() => {
    const heading = document.querySelector("h1");
    document.title = heading ? `${heading.textContent} | RenderWren` : "RenderWren";
    if (heading && kind !== "guest") {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [kind]);

  if (!screen) return <main className="loading" role="status">Loading…</main>;
  if (screen.kind === "error") return (
    <main className="workspace">
      <h1>Connection problem</h1>
      <Warning>{screen.message}</Warning>
      <Button className="primary" onClick={reload}>Try again</Button>
    </main>
  );
  if (screen.kind === "guest") return <SignIn refresh={reload} />;
  return <SignedIn key={`${screen.user.id}:${location.pathname}:${kind}`} screen={screen} reload={reload} />;
}

createRoot(document.getElementById("root")!).render(<App />);
