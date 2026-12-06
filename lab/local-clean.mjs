/**
 * Clean Chrome lab. No remote-debugging port, so CDP is not attached by us.
 *   CHROME=/path/to/chrome node lab/local-clean.mjs
 *
 * Cases:
 *   closed               DevTools not requested
 *   auto-open-devtools   Chrome's own flag, which docks DevTools without a driver
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLab } from './server.mjs';
import { expectCleanSession } from '../src/report.js';
import { buildReport, formatReport } from '../src/report.js';

const cases = [
  { id: 'closed', args: [] },
  { id: 'auto-open-devtools', args: ['--auto-open-devtools-for-tabs'] },
];

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function waitFor(results, caseId, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      const hit = results.find((row) => row.caseId === caseId && row.signature);
      if (hit) { clearInterval(timer); resolve(hit); return; }
      if (Date.now() - start > timeoutMs) { clearInterval(timer); resolve(null); }
    }, 100);
  });
}

function launch(chrome, args, profile) {
  return spawn(chrome, [
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--window-size=1280,800',
    ...args,
  ], { stdio: 'ignore', detached: true });
}

function stopChrome(child) {
  if (!child?.pid) return Promise.resolve();
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
      resolve();
    }, 2000);
    child.once('exit', () => { clearTimeout(giveUp); resolve(); });
    try { process.kill(-child.pid, 'SIGTERM'); }
    catch { try { child.kill('SIGTERM'); } catch { /* already gone */ } }
  });
}

const chrome = findChrome();
if (!chrome) {
  console.error('Chrome was not found. Set CHROME to the binary. The unit tests do not need it.');
  process.exit(1);
}

const lab = await startLab();
const sessions = [];
console.log(`lab ${lab.url}`);
console.log(`chrome ${chrome}`);

for (const item of cases) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'devTools-snitch-'));
  const child = launch(chrome, [...item.args, `${lab.url}?case=${item.id}`], profile);
  const row = await waitFor(lab.results, item.id, 15_000);
  await stopChrome(child);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch (error) { console.error(`profile cleanup: ${error.message}`); }
  if (!row) {
    sessions.push({
      provider: 'local-chrome', driver: 'none', caseId: item.id, browser: 'chrome', pass: false,
      mismatches: [{ path: 'signature', expected: 'a posted signature', actual: null }],
      signature: { headline: 'Unable: the page did not post a signature within 15 seconds.', outcome: { devtools: { state: 'unable' }, cdp: { state: 'unable' }, movement: { state: 'unable', signature: null } }, probes: [], env: {} },
    });
    continue;
  }
  const graded = expectCleanSession(item.id, row.signature);
  sessions.push({
    provider: 'local-chrome',
    driver: 'none',
    caseId: item.id,
    browser: row.signature.env?.browser,
    browserVersion: row.signature.env?.version,
    os: row.signature.env?.os,
    signature: row.signature,
    pass: graded.pass,
    mismatches: graded.mismatches,
  });
}

await lab.close();
const report = buildReport(sessions);
const dir = new URL('../reports/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });
const file = new URL(`local-${report.generatedAt.replace(/[:.]/g, '-')}.json`, dir);
fs.writeFileSync(file, JSON.stringify(report, null, 2));
console.log(formatReport(report));
console.log(`\nwrote ${file.pathname}`);
process.exit(report.summary.failed ? 1 : 0);
