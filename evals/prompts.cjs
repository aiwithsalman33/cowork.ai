/**
 * Turns the exported prompt files (apps/api/src/llm/prompts/exported/*.txt) into chat messages for
 * promptfoo. Each file is "# <version>", the system prompt, then "--- user ... ---" sections.
 * {{placeholders}} are filled from the test's vars; missing ones become empty strings.
 */
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'apps', 'api', 'src', 'llm', 'prompts', 'exported');

function fill(text, vars) {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k) => (vars[k] === undefined ? '' : String(vars[k])));
}

function messages(feature, vars) {
  const raw = fs.readFileSync(path.join(DIR, `${feature}.txt`), 'utf8').replace(/^# .*\n/, '');
  const parts = raw.split(/\n--- user[^\n]*---\n/);
  const out = [{ role: 'system', content: fill(parts[0], vars).trim() }];
  // agent: an optional untrusted customer-memory turn comes before the real message
  if (feature === 'agent' && parts.length === 3) {
    if (vars.customer_memory) {
      out.push({ role: 'user', content: fill(parts[1], vars).trim() });
      out.push({ role: 'assistant', content: 'Noted.' });
    }
    out.push({ role: 'user', content: fill(parts[2], vars).trim() });
  } else {
    out.push({ role: 'user', content: fill(parts[parts.length - 1], vars).trim() });
  }
  return out;
}

const make =
  (feature) =>
  ({ vars }) =>
    JSON.stringify(messages(feature, vars));

module.exports = {
  agent: make('agent'),
  memory: make('memory'),
  skill: make('skill-creator'),
  boss: make('boss'),
};
