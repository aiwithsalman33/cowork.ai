/* global __ENV */
/**
 * API latency on the perf seed (docs/OPTIMIZATION.md). LOCAL ONLY: 20 virtual users for 30 s
 * against one endpoint, signed in as perf@cowork.local (load/perf/seed.ts).
 *
 * Runs in the k6 container on the docker compose network and calls the API directly (app:4000):
 *
 *   docker run --rm -i --network coworkai-local_default -e ENDPOINT=conversations \
 *     grafana/k6 run --quiet - < load/perf/bench.js
 *
 * ENDPOINT = conversations | thread | thread_poll | dashboard
 *
 * Each request carries its own X-Forwarded-For so the global 600/min per-IP rate limit (which
 * honours TRUST_PROXY=1 in docker-compose.yml) does not turn the run into a 429 benchmark.
 */
import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';

const BASE = __ENV.BASE_URL || 'http://app:4000';
const ENDPOINT = __ENV.ENDPOINT || 'conversations';

export const options = {
  scenarios: { api: { executor: 'constant-vus', vus: 20, duration: __ENV.DURATION || '30s' } },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
};

export function setup() {
  const res = http.post(
    `${BASE}/api/auth/login`,
    JSON.stringify({ email: 'perf@cowork.local', password: 'perf-password-123' }),
    { headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.250.0.1' } },
  );
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${res.body}`);
  const cookie = Object.entries(res.cookies)
    .map(([name, list]) => `${name}=${list[0].value}`)
    .join('; ');
  const params = { headers: { cookie, 'x-forwarded-for': '10.250.0.2' } };
  // the conversation with the most messages, and its newest message id (for ?after=)
  const list = http.get(`${BASE}/api/conversations`, params).json('conversations');
  const convo = list.reduce((a, b) => (b.messageCount > a.messageCount ? b : a));
  const thread = http.get(`${BASE}/api/conversations/${convo.id}/messages`, params).json('messages');
  return { cookie, convoId: convo.id, lastId: thread[thread.length - 1].id };
}

export default function (data) {
  const n = exec.scenario.iterationInTest;
  const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
  const url = {
    conversations: `${BASE}/api/conversations`,
    thread: `${BASE}/api/conversations/${data.convoId}/messages`,
    thread_first: `${BASE}/api/conversations/${data.convoId}/messages?limit=50`,
    thread_poll: `${BASE}/api/conversations/${data.convoId}/messages?after=${data.lastId}`,
    dashboard: `${BASE}/api/dashboard`,
  }[ENDPOINT];
  const res = http.get(url, { headers: { cookie: data.cookie, 'x-forwarded-for': ip } });
  check(res, { 'status 200': (r) => r.status === 200 });
}

/** One JSON line per run: what load/perf/bench.sh collects into the table. */
export function handleSummary(data) {
  const d = data.metrics.http_req_duration.values;
  const line = {
    endpoint: ENDPOINT,
    requests: data.metrics.http_reqs.values.count,
    rps: Math.round(data.metrics.http_reqs.values.rate),
    failed: data.metrics.http_req_failed.values.rate,
    avg: +d.avg.toFixed(1),
    p50: +d.med.toFixed(1),
    p95: +d['p(95)'].toFixed(1),
    p99: +d['p(99)'].toFixed(1),
  };
  return { stdout: JSON.stringify(line) + '\n' };
}
