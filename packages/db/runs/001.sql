CREATE TABLE runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects,
  -- Revocation deletes a credential, never its submissions.
  token_id uuid NOT NULL,
  submission_key text COLLATE "C" NOT NULL CHECK (submission_key ~ '^[!-~]{1,128}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  state text NOT NULL DEFAULT 'uploading' CHECK (state IN ('uploading', 'queued')),
  manifest jsonb NOT NULL,
  branch text GENERATED ALWAYS AS (manifest #>> '{git,branch}') STORED NOT NULL,
  sha text GENERATED ALWAYS AS (manifest #>> '{git,sha}') STORED NOT NULL,
  suite text GENERATED ALWAYS AS (manifest ->> 'suite') STORED NOT NULL,
  producer text GENERATED ALWAYS AS (manifest ->> 'producer') STORED NOT NULL,
  case_count integer GENERATED ALWAYS AS (jsonb_array_length(manifest -> 'cases')) STORED NOT NULL,
  image_count integer NOT NULL,
  failed_captures integer NOT NULL,
  failed_scans integer NOT NULL,
  issues integer NOT NULL CHECK (issues >= 0),
  CHECK (case_count BETWEEN 1 AND 5000),
  CHECK (failed_captures BETWEEN 0 AND case_count),
  CHECK (failed_scans BETWEEN 0 AND case_count - failed_captures),
  CHECK (image_count BETWEEN 0 AND case_count - failed_captures),
  UNIQUE (project_id, submission_key),
  UNIQUE (id, project_id)
);
CREATE INDEX ON runs (project_id, created_at DESC, id DESC);
CREATE INDEX ON runs (project_id, branch, created_at DESC, id DESC);

CREATE TABLE run_reservations (
  run_id uuid,
  project_id uuid,
  digest text COLLATE "C" CHECK (digest ~ '^[0-9a-f]{64}$'),
  bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 33554432),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 5000),
  PRIMARY KEY (run_id, project_id, digest),
  FOREIGN KEY (run_id, project_id) REFERENCES runs (id, project_id)
);

CREATE TABLE run_receipts (
  run_id uuid,
  project_id uuid,
  digest text COLLATE "C",
  PRIMARY KEY (run_id, project_id, digest),
  FOREIGN KEY (run_id, project_id, digest) REFERENCES run_reservations
);

CREATE TABLE artifact_refs (
  run_id uuid,
  project_id uuid,
  digest text COLLATE "C",
  PRIMARY KEY (run_id, project_id, digest),
  FOREIGN KEY (run_id, project_id, digest) REFERENCES run_receipts
);

-- A zero-based index into the sealed manifest identifies even a multi-KiB case key.
CREATE TABLE run_jobs (
  run_id uuid REFERENCES runs,
  case_index integer CHECK (case_index BETWEEN 0 AND 4999),
  PRIMARY KEY (run_id, case_index)
);
