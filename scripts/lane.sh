#!/bin/sh
# Per-lane environment on the shared dev Postgres (compose.yaml). Creates the lane's
# database feddit_core_<lane> if needed, applies the migrations, and prints the exports:
#
#   lane_env=$(sh scripts/lane.sh az) && eval "$lane_env"
#
# (A bare eval "$(sh scripts/lane.sh az)" would hide a failure.) The S3 values are the
# compose MinIO's root user and its default region.
# Ports come from the Phase 1 plan's table (G0 18300 ... root 18399); spike ports
# 18100-18299 are never used. Tests recreate feddit_core_<lane>_test themselves.
set -eu
# A failure prints nothing on stdout, so `eval` would succeed with no environment: say so.
report_failure() {
  status=$?
  [ "$status" = 0 ] || echo "lane.sh: failed (exit $status); nothing was exported" >&2
}
trap report_failure EXIT

lane=$(printf '%s' "${1:?usage: sh scripts/lane.sh <lane>}" | tr 'A-Z-' 'a-z_')
case "$lane" in
  g0) port=18300 ;; az) port=18301 ;; a) port=18302 ;; fit) port=18303 ;; md) port=18304 ;;
  ui) port=18305 ;; b1) port=18306 ;; b2) port=18307 ;; f) port=18308 ;; fed_a) port=18309 ;;
  fed_b) port=18310 ;; rem) port=18311 ;; d) port=18312 ;; c1) port=18313 ;; composer) port=18314 ;;
  e1) port=18315 ;; e2) port=18316 ;; disc) port=18317 ;; safe) port=18318 ;; rep) port=18319 ;;
  modf) port=18320 ;; adm) port=18321 ;; lab) port=18322 ;; b06) port=18323 ;; comm) port=18324 ;;
  fed_c) port=18325 ;; root) port=18399 ;;
  *) echo "lane.sh: unknown lane '$1'" >&2; exit 1 ;;
esac

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
# The untracked local settings compose.yaml describes, from this checkout's own .env only (each
# worktree has its own). Lines are KEY=value, optionally after `export ` and in single or double
# quotes; a line starting with # is a comment. The environment wins over the file.
setting() {
  [ -f "$root/.env" ] || return 0
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*=[[:space:]]*//p" "$root/.env" | tail -n 1 |
    sed -E "s/[[:space:]]+#.*$//; s/^\"(.*)\"[[:space:]]*$/\\1/; s/^'(.*)'[[:space:]]*$/\\1/"
}
project=${FEDDIT_DEV_PROJECT:-$(setting FEDDIT_DEV_PROJECT)}
user=${DEV_SERVICE_USER:-$(setting DEV_SERVICE_USER)}
if [ -n "$project" ] && [ -z "$user" ]; then
  echo "lane.sh: FEDDIT_DEV_PROJECT is set but DEV_SERVICE_USER is not; set both (compose.yaml says why)" >&2
  exit 1
fi
if [ -z "$project" ] && [ -n "$user" ]; then
  echo "lane.sh: DEV_SERVICE_USER is set but FEDDIT_DEV_PROJECT is not; set both (compose.yaml says why)" >&2
  exit 1
fi
FEDDIT_DEV_PROJECT=${project:-feddit-core-dev}
DEV_SERVICE_USER=${user:-feddit-core}
export FEDDIT_DEV_PROJECT DEV_SERVICE_USER
user=$DEV_SERVICE_USER
compose() { docker compose --project-directory "$root" -f "$root/compose.yaml" "$@"; }

# Never recreate a container: one that exists must have the settings this checkout would give it.
cid=$(compose ps -a -q postgres 2>/dev/null || true)
if [ -n "$cid" ]; then
  want=$(compose config --hash postgres | awk '{print $2}')
  have=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$cid")
  if [ "$want" != "$have" ]; then
    echo "lane.sh: $FEDDIT_DEV_PROJECT's postgres was created with other settings; refusing to touch it (compose.yaml says which to set)" >&2
    exit 1
  fi
fi
db="feddit_core_$lane"
host=$(printf '%s' "$lane" | tr '_' '-')
server="postgres://$user:$user@127.0.0.1:18432"

compose up -d --no-recreate --wait postgres >&2
exists=$(compose exec -T postgres psql -U "$user" -d "$user" -tAc "select 1 from pg_database where datname = '$db'")
[ "$exists" = 1 ] || compose exec -T postgres createdb -U "$user" "$db" >&2
if ! migrated=$(DATABASE_URL="$server/$db" PUBLIC_ORIGIN="https://$host.feddit-core.test" pnpm --dir "$root" --silent db:migrate 2>&1); then
  printf '%s\n' "$migrated" >&2
  case "$migrated" in
    *MigrationHistoryError*)
      echo "lane.sh: $db was migrated from older migration files (0001 was regenerated since). Recreate it; this deletes its data:" >&2
      echo "  docker exec <postgres container> dropdb -U $user --force $db && sh scripts/lane.sh $1" >&2
      ;;
  esac
  exit 1
fi
printf '%s\n' "$migrated" >&2

cat <<ENV
export FEDDIT_CORE_LANE=$lane
export PORT=$port
export DATABASE_URL=$server/$db
export TEST_DATABASE_URL=$server/${db}_test
export PUBLIC_ORIGIN=https://$host.feddit-core.test
export SMTP_URL=smtp://127.0.0.1:18425
export S3_ENDPOINT=http://127.0.0.1:18490
export S3_BUCKET=feddit-core-$host
export S3_REGION=us-east-1
export S3_ACCESS_KEY_ID=$user
export S3_SECRET_ACCESS_KEY=$user-dev-secret
ENV
