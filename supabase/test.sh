#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
db=$(docker run -d --rm --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine)
trap 'docker stop -t 1 "$db" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
cat tests/setup.sql migrations/*.sql tests/access.sql tests/queue.sql tests/claude.sql |
  docker exec -i "$db" psql -Xq -U postgres -v ON_ERROR_STOP=1
cd ..
node supabase/tests/worker.mjs "$db"
echo "Database checks passed"
