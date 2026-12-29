import { useState } from "react";
import { Input, InputClear, InputGroup } from "@ui-sdk/react/input";
import {
  ArrowLeft, ArrowRight, Eye, FolderOpen, MessageSquareText, Plus, Search, Settings2, ShieldCheck, UserRound, Users, X,
} from "lucide-react";
import type { Page, Project, Role } from "./api";
import { Link, useWorkspace } from "./workspace";
import { RunHistory } from "../runs/history";

const roles = {
  viewer: { label: "Viewer", icon: Eye, description: "You can view this project." },
  reviewer: { label: "Reviewer", icon: MessageSquareText, description: "You can view this project and review changes." },
  maintainer: { label: "Maintainer", icon: ShieldCheck, description: "You can review changes and manage project access and tokens." },
};

export function RoleTag({ role }: { role: Role }) {
  const { icon: Icon, label } = roles[role];
  return <span className={`tag ${role}`}><Icon />{label}</span>;
}

function Sources({ project }: { project: Project }) {
  return (
    <span className="sources">
      {project.sources.map(({ kind, name, role }) => (
        <span key={`${kind}:${name}`}>
          {kind === "user" ? <UserRound /> : <Users />}
          {kind === "user" ? "Direct" : `${name} team`}
          <span className="source-role">{roles[role].label}</span>
        </span>
      ))}
    </span>
  );
}

function Landscape({ id }: { id: string }) {
  const seed = parseInt(id.slice(0, 4), 16);
  return (
    <svg aria-hidden="true" viewBox="0 0 64 52" className={`landscape palette-${seed % 4}`}>
      <rect width="64" height="52" fill="var(--sky)" />
      <circle cx={14 + seed % 36} cy="15" r="7" fill="var(--sun)" />
      <path d={`M0 33 17 ${13 + seed % 17} 39 29 64 17V52H0Z`} fill="var(--hills)" />
      <path d={`M0 42Q28 40 64 ${20 + seed % 19}V52H0Z`} fill="currentColor" />
      <path d="M0 27Q17 31 51 52H0Z" fill="var(--ink)" />
    </svg>
  );
}

export function Projects({ projects }: { projects: Project[] }) {
  const { user } = useWorkspace();
  const [query, setQuery] = useState("");
  const matching = projects.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <div className="heading">
        <h1>My projects</h1>
        {user.operator && <Link className="primary" href="/admin/projects"><Plus />New project</Link>}
      </div>
      {!projects.length ? (
        <section className="empty">
          <FolderOpen />
          <h2>No projects yet</h2>
          <p>Ask a maintainer to give you access directly or through a team.</p>
          {user.operator && <p>You can also create a project and choose yourself as its maintainer.</p>}
        </section>
      ) : (
        <>
          <div className="filter">
            <InputGroup>
              <Search />
              <Input aria-label="Search projects" placeholder="Search projects" value={query} onValueChange={setQuery} />
              <InputClear aria-label="Clear search"><X /></InputClear>
            </InputGroup>
            <span aria-live="polite">{matching.length} {matching.length === 1 ? "project" : "projects"}</span>
          </div>
          {matching.length ? (
            <div className="picker">
              <div className="columns" aria-hidden="true">
                <span>Project</span><span>Access via</span><span>Your role</span>
              </div>
              <ul>
                {matching.map((project) => (
                  <li key={project.id} className="project">
                    <Link href={`/projects/${project.id}`} className="project-name">
                      <Landscape id={project.id} />{project.name}
                    </Link>
                    <Sources project={project} />
                    <RoleTag role={project.role} />
                    <ArrowRight />
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className="empty">No projects match your search.</p>}
        </>
      )}
    </>
  );
}

export function ProjectDetail({ page }: { page: Extract<Page, { kind: "project" }> }) {
  const { project } = page;
  return (
    <>
      <Link href="/" className="back"><ArrowLeft />My projects</Link>
      <div className="heading project-heading">
        <h1><Landscape id={project.id} />{project.name}</h1>
        {project.role === "maintainer" && (
          <Link href={`/projects/${project.id}/settings`} className="secondary"><Settings2 />Project settings</Link>
        )}
      </div>
      <RunHistory page={page} />
      <section className="panel">
        <div className="line"><h2>Your access</h2><RoleTag role={project.role} /></div>
        <p>{roles[project.role].description}</p>
        <Sources project={project} />
      </section>
    </>
  );
}
