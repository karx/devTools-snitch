/**
 * Cross-browser run on BrowserStack Automate.
 * Every session is driven, so the grade is "did we call CDP out?", not "did a person open DevTools?".
 *
 *   BROWSERSTACK_USERNAME=... BROWSERSTACK_ACCESS_KEY=... npm run lab:browserstack
 *
 * Installs: npm install   (esbuild and playwright-core are dev dependencies)
 * The script reads playwright-core's own version and sends it as client.playwrightVersion.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { matrix } from './matrix.js';
import { buildReport, expectDriverSession, formatReport } from '../src/report.js';

const user = process.env.BROWSERSTACK_USERNAME;
const key = process.env.BROWSERSTACK_ACCESS_KEY;
if (!user || !key) {
  console.error('Set BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY. Nothing was sent.');
  process.exit(1);
}

const require = createRequire(import.meta.url);
let chromium;
let esbuild;
let playwrightVersion;
try {
  ({ chromium } = await import('playwright-core'));
  esbuild = await import('esbuild');
  playwrightVersion = require('playwright-core/package.json').version;
} catch (error) {
  console.error(`Install lab dependencies with npm install in this directory. ${error.message}`);
  process.exit(1);
}

const bundled = await esbuild.build({
  absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
  entryPoints: ['src/index.js'],
  bundle: true,
  format: 'iife',
  globalName: 'DevToolsSnitch',
  write: false,
  platform: 'browser',
});
const html = `<!doctype html>
<meta charset="utf-8">
<title>devTools-snitch</title>
<pre id="out"></pre>
<script>${bundled.outputFiles[0].text}</script>
<script>
  const detector = DevToolsSnitch.createDetector({});
  detector.start();
  setTimeout(() => { window.__done = detector.signature(); }, 1800);
</script>`;

const sessions = [];
for (const platform of matrix) {
  const name = `${platform.browser} ${platform.browser_version} on ${platform.os} ${platform.os_version}`;
  const caps = {
    ...platform,
    'browserstack.username': user,
    'browserstack.accessKey': key,
    'client.playwrightVersion': playwrightVersion,
    project: 'devTools-snitch',
    build: 'devTools-snitch',
    name,
  };
  const endpoint = `wss://cdp.browserstack.com/playwright?caps=${encodeURIComponent(JSON.stringify(caps))}`;
  console.log(`connecting ${name}`);
  let browser;
  try {
    browser = await chromium.connect(endpoint);
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__done, null, { timeout: 20_000 });
    const signature = await page.evaluate(() => window.__done);
    const graded = expectDriverSession(signature);
    sessions.push({
      provider: 'browserstack',
      driver: 'cdp',
      caseId: 'driven',
      browser: platform.browser,
      browserVersion: signature?.env?.version || platform.browser_version,
      os: platform.os,
      osVersion: platform.os_version,
      signature,
      pass: graded.pass,
      mismatches: graded.mismatches,
    });
    console.log(`${graded.pass ? 'pass' : 'FAIL'}  ${signature?.headline || 'no signature'}`);
  } catch (error) {
    sessions.push({
      provider: 'browserstack',
      driver: 'cdp',
      caseId: 'driven',
      browser: platform.browser,
      browserVersion: platform.browser_version,
      os: platform.os,
      osVersion: platform.os_version,
      pass: false,
      mismatches: [{ path: 'session', expected: 'a signature', actual: String(error?.message || error) }],
      signature: {
        headline: `Unable: the BrowserStack session failed. ${error?.message || error}`,
        outcome: {
          devtools: { state: 'unable' },
          cdp: { state: 'unable' },
          movement: { state: 'unable', signature: null },
        },
        probes: [],
        env: { browser: platform.browser, version: platform.browser_version, os: platform.os },
      },
    });
    console.log(`FAIL  ${name}: ${error?.message || error}`);
  } finally {
    await browser?.close().catch(() => {});
  }
}

const report = buildReport(sessions);
const dir = new URL('../reports/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });
const file = new URL(`browserstack-${report.generatedAt.replace(/[:.]/g, '-')}.json`, dir);
fs.writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\n${formatReport(report)}`);
console.log(`\nwrote ${file.pathname}`);
process.exit(report.summary.failed ? 1 : 0);
