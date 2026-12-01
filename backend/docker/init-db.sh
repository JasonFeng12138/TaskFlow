#!/usr/bin/env bash
set -euo pipefail

psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=app_password="$TASKFLOW_DB_PASSWORD" <<'SQL'
CREATE ROLE taskflow LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
ALTER DATABASE taskflow OWNER TO taskflow;
REVOKE CONNECT ON DATABASE taskflow FROM PUBLIC;
SQL
