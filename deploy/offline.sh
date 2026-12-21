#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
commit=$(git rev-parse HEAD)
image=$(docker image inspect renderwren-mirror:02 --format '{{.Id}}')
out="$PWD/evidence/offline-$commit"
mkdir -p "$out"
source deploy/postgres.sh
start_postgres --network none
git archive "$commit" | docker run --rm -i --pull=never --network "container:$pg" \
  --cpus=4 --memory=8g --shm-size=1g --volume "$out:/work/evidence" \
  --env DATABASE_URL \
  --env "COMMIT=$commit" --env "MIRROR=$image" "$image" \
  bash -ec 'tar xf -; bash deploy/check.sh' 2>&1 | tee "$out/transcript.log"
