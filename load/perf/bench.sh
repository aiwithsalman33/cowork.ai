#!/bin/sh
# Runs load/perf/bench.js for each endpoint (20 VUs, 30 s each) against `docker compose up`.
#   sh load/perf/bench.sh [endpoints...]     default: conversations thread thread_first thread_poll dashboard
# Prints one JSON line per endpoint (latency in ms).
set -e
cd "$(dirname "$0")"
NET="${NETWORK:-coworkai-local_default}"
for ep in ${@:-conversations thread thread_first thread_poll dashboard}; do
  docker run --rm -i --network "$NET" -e ENDPOINT="$ep" -e DURATION="${DURATION:-30s}" \
    grafana/k6 run --quiet - < bench.js
  sleep 3
done
