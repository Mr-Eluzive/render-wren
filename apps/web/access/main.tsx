import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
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
import { Link, type Notice, Workspace } from "./workspace";
import "./style.css";
import { RunDetail } from "../runs/detail";
import "../runs/style.css";

Object.assign(window, { agent: createAgent() });

type Ready = Extract<Screen, { kind: "ready" }>;

function Masthead({ screen, signOut, reload }: { screen: Ready; signOut: () => void; reload: () => void }) {
  const { api, user, path } = screen;
  const [error, setError] = useState("");
  return (
    <header>
      <div className="masthead">
        <Link href="/"><Brand /></Link>
        <nav aria-label="Main">
          <Link href="/" active={path === "/" || path.startsWith("/projects/") || path.startsWith("/runs/")}>
            <FolderClosed />My projects
          </Link>
          {user.operator && (
            <Link href="/admin" active={path.startsWith("/admin")}>
              <Settings2 />Administration
            </Link>
          )}
        </nav>
        <Link href="/account" className="account" label="Account" active={path === "/account"}>
          <CircleUserRound /><span title={user.email}>Account</span>
        </Link>
        <Button className="logout" aria-label="Sign out" onClick={async () => {
          try {
            await request(api.DELETE("/api/v1/session"));
            signOut();
          } catch (error) {
            if (error instanceof RequestError && error.status === 401) signOut();
            else {
              setError(message(error));
              reload();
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
    case "project": return <ProjectDetail page={page} />;
    case "run": return <RunDetail page={page} />;
    case "settings": return <Settings page={page} />;
    case "admin":
    case "adminAudit": return <Administration page={page} />;
    case "account": return <Account tokens={page.tokens} />;
    case "unavailable": {
      const resource = location.pathname.startsWith("/projects/") ? "Project"
        : location.pathname.startsWith("/runs/") ? "Run" : "Page";
      return (
        <>
          <h1>{page.status === 404 ? resource : "Page"} unavailable</h1>
          <p>{page.status === 403 ? "You don’t have permission to open this page." : "Check the link or ask for access."}</p>
          <Link className="back" href="/"><ArrowLeft />My projects</Link>
        </>
      );
    }
  }
}

function RouteContent({ screen, reload }: { screen: Ready; reload: () => void }) {
  const [notice, setNotice] = useState<Notice>();
  const { user, api, page } = screen;
  return (
    <Workspace value={{ user, api, refresh: (notice) => { setNotice(notice); reload(); } }}>
      {notice && <Feedback notice={notice} clear={() => setNotice(undefined)} />}
      <Content page={page} />
    </Workspace>
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>();
  const [navigating, setNavigating] = useState(false);
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const current = ++sequence.current;
    const next = await load(location.pathname, location.search);
    if (sequence.current === current) {
      setScreen(next.kind === "ready" && next.page.kind === "run"
        ? { ...next, page: { ...next.page, search: location.search } }
        : next);
      setNavigating(false);
    }
  }, []);

  function signOut() {
    ++sequence.current;
    history.replaceState(null, "", "/");
    setNavigating(false);
    setScreen({ kind: "guest" });
  }

  const visit = useEffectEvent(() => {
    if (!navigating && screen?.kind === "ready" && screen.page.kind === "run" && screen.path === location.pathname) {
      setScreen({ ...screen, page: { ...screen.page, search: location.search } });
      return;
    }
    setNavigating(true);
    void reload();
  });

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setScreen(undefined);
        void reload();
      }
    };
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
  const path = screen?.kind === "ready" ? screen.path : location.pathname;
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    const heading = document.querySelector("h1");
    document.title = heading ? `${heading.textContent} | RenderWren` : "RenderWren";
    if (heading && kind !== "guest") {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [kind, path]);

  if (!screen) return <main className="loading" role="status">Loading…</main>;
  if (screen.kind === "error") return (
    <main className="workspace">
      <h1>Connection problem</h1>
      <Warning>{screen.message}</Warning>
      <Button className="primary" onClick={reload}>Try again</Button>
    </main>
  );
  if (screen.kind === "guest") return <SignIn refresh={reload} />;
  return (
    <>
      <Masthead key={screen.user.id} screen={screen} reload={reload} signOut={signOut} />
      <main className="workspace" aria-busy={navigating || undefined}>
        <RouteContent key={`${screen.user.id}:${screen.path}:${kind}`} screen={screen} reload={reload} />
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
