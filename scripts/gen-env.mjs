#!/usr/bin/env node
// Generates an env file with strong random secrets.
//
//   node scripts/gen-env.mjs                 → .env              (local docker compose)
//   node scripts/gen-env.mjs --production    → .env.production   (paste into Dokploy for a NEW deploy)
//
// Never overwrites an existing file: changing ENCRYPTION_KEY or the database password on a running
// install makes saved keys unreadable or locks the app out of its database.
import console from 'node:console';
import process from 'node:process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const production = process.argv.includes('--production');
const target = join(root, production ? '.env.production' : '.env');

if (existsSync(target)) {
  console.error(
    `${target} already exists; not overwriting it. Delete it first if you really want new secrets.`,
  );
  process.exit(1);
}

const hex = (n) => randomBytes(n).toString('hex');
// Letters and digits only, so it is safe inside a postgres:// URL.
const password = (n) => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(randomBytes(n), (b) => abc[b % abc.length]).join('');
};

const values = {
  POSTGRES_USER: 'workengine',
  POSTGRES_DB: 'workengine',
  POSTGRES_PASSWORD: password(32),
  JWT_SECRET: randomBytes(48).toString('base64url'),
  ENCRYPTION_KEY: hex(32),
  ADMIN_PASSWORD: `${password(16)}!9`,
};

let out;
if (production) {
  // Start from the documented Dokploy template and fill the secrets in.
  out = readFileSync(join(root, 'dokploy.env.example'), 'utf8');
  for (const [k, v] of Object.entries(values)) {
    out = out.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`);
  }
  out = `# GENERATED ${new Date().toISOString()} — for a NEW deploy only. Keep it secret; never commit it.\n${out}`;
} else {
  out = `# Work Engine AI — local docker compose (generated ${new Date().toISOString()})
# Gitignored. Used by docker-compose.yml. Keep ENCRYPTION_KEY once you have saved API keys.

POSTGRES_USER=${values.POSTGRES_USER}
POSTGRES_DB=${values.POSTGRES_DB}
POSTGRES_PASSWORD=${values.POSTGRES_PASSWORD}

JWT_SECRET=${values.JWT_SECRET}
ENCRYPTION_KEY=${values.ENCRYPTION_KEY}

ADMIN_EMAIL=admin@workengine.local
ADMIN_PASSWORD=${values.ADMIN_PASSWORD}
`;
}

writeFileSync(target, out, { mode: 0o600 });
console.log(`Wrote ${target}`);
