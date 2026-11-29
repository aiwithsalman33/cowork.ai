/* global __ENV */
/**
 * Load test for the Telegram webhook (audit M20). STAGING ONLY — never point this at production.
 *
 *   k6 run -e BASE_URL=https://staging.example.com -e CHANNEL_ID=<channel id> -e SECRET=<webhookSecret> load/k6-telegram.js
 *
 * Staging must run with LLM_FAKE=true so no AI provider is called. Sends valid Telegram updates
 * (correct secret header, unique update_id) from many simulated customers. See docs/DEPLOY.md.
 */
import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';

const BASE_URL = __ENV.BASE_URL;
const CHANNEL_ID = __ENV.CHANNEL_ID;
const SECRET = __ENV.SECRET;

if (!BASE_URL || !CHANNEL_ID || !SECRET)
  throw new Error('Set BASE_URL, CHANNEL_ID and SECRET (see docs/DEPLOY.md)');
if (/coworkai\.zenautomations\.in/i.test(BASE_URL) && !/staging/i.test(BASE_URL))
  throw new Error('Refusing to load-test production. Use a staging URL.');

export const options = {
  scenarios: {
    webhook: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 }, // ramp up
        { duration: '3m', target: 50 }, // hold
        { duration: '20s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:telegram_webhook}': ['p(95)<500'],
  },
};

const QUESTIONS = [
  'What are your timings today?',
  'Do you deliver to Kothrud?',
  'How much is Kaju Katli 500g?',
  'Can I book a table for 4 at 8pm?',
  'Is the shop open on Sunday?',
];

// unique across VUs and runs: time-based base + global iteration counter
const BASE_ID = Math.floor(Date.now() / 1000) * 1000;

export default function () {
  const it = exec.scenario.iterationInTest;
  const updateId = BASE_ID + it;
  const customer = 900000000 + (exec.vu.idInTest % 500); // 500 simulated customers
  const body = JSON.stringify({
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      text: QUESTIONS[it % QUESTIONS.length],
      chat: { id: customer, type: 'private', first_name: `Load ${customer}` },
      from: { id: customer, is_bot: false, first_name: `Load ${customer}` },
    },
  });
  const res = http.post(`${BASE_URL}/webhooks/telegram/${CHANNEL_ID}`, body, {
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET },
    tags: { endpoint: 'telegram_webhook' },
  });
  check(res, { 'webhook accepted (200)': (r) => r.status === 200 });
}
