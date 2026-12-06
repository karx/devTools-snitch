/** Combine every reports/*.json file into reports/latest.json and print it. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReport, formatReport } from '../src/report.js';

const dir = fileURLToPath(new URL('../reports/', import.meta.url));
fs.mkdirSync(dir, { recursive: true });
const files = fs.readdirSync(dir).filter((name) => name.endsWith('.json') && name !== 'latest.json');

function fromSavedRun(run) {
  const probes = Array.isArray(run.signature?.probes)
    ? run.signature.probes
    : Object.entries(run.probes || {}).map(([id, status]) => ({ id, status }));
  const outcome = run.signature?.outcome || {
    devtools: { state: run.outcome?.devtools },
    cdp: { state: run.outcome?.cdp },
    movement: { state: run.outcome?.movement, signature: { pattern: run.outcome?.movementPattern ?? null } },
  };
  return {
    provider: run.provider,
    driver: run.driver,
    caseId: run.caseId,
    browser: run.browser,
    browserVersion: run.browserVersion,
    os: run.os,
    osVersion: run.osVersion,
    pass: run.pass,
    mismatches: run.mismatches || [],
    signature: {
      headline: run.signature?.headline || run.headline,
      outcome,
      probes,
      env: run.signature?.env || { browser: run.browser, version: run.browserVersion, os: run.os },
    },
  };
}

const sessions = [];
for (const name of files) {
  const json = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  for (const run of json.runs || []) sessions.push(fromSavedRun(run));
}

if (!sessions.length) {
  console.log('No reports yet. Run npm run lab:local or npm run lab:browserstack.');
  process.exit(0);
}

const report = buildReport(sessions);
fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(report, null, 2));
console.log(formatReport(report));
console.log(`\nwrote ${path.join(dir, 'latest.json')}`);
