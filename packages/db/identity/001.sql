CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  operator boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  secret_hash text UNIQUE NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  secret_hash text UNIQUE NOT NULL,
  csrf text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON sessions (user_id);

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL
);

CREATE TABLE credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users,
  project_id uuid REFERENCES projects,
  name text NOT NULL,
  secret_hash text UNIQUE NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (num_nonnulls(user_id, project_id) = 1)
);
CREATE INDEX ON credentials (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX ON credentials (project_id) WHERE project_id IS NOT NULL;

CREATE TABLE teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL
);

CREATE TABLE team_members (
  team_id uuid REFERENCES teams,
  user_id uuid REFERENCES users,
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX ON team_members (user_id, team_id);

CREATE TYPE project_role AS ENUM ('viewer', 'reviewer', 'maintainer');
CREATE TABLE user_grants (
  project_id uuid REFERENCES projects,
  user_id uuid REFERENCES users,
  role project_role NOT NULL,
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX ON user_grants (user_id, project_id);

CREATE TABLE team_grants (
  project_id uuid REFERENCES projects,
  team_id uuid REFERENCES teams,
  role project_role NOT NULL,
  PRIMARY KEY (project_id, team_id)
);
CREATE INDEX ON team_grants (team_id, project_id);

CREATE VIEW active_grants AS
  SELECT g.project_id, u.id AS user_id, 'user' AS kind, u.email AS name, g.role
    FROM user_grants g JOIN users u ON u.id = g.user_id
    WHERE u.active
  UNION ALL
  SELECT g.project_id, u.id, 'team', t.name, g.role
    FROM team_grants g JOIN teams t ON t.id = g.team_id
    JOIN team_members m USING (team_id)
    JOIN users u ON u.id = m.user_id
    WHERE u.active;

CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES users,
  project_id uuid REFERENCES projects,
  action text NOT NULL,
  target text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_log (project_id, at DESC, id DESC);
