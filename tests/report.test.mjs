import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, formatReport, gradeRun, expectDriverSession, expectCleanSession, buildSignature, retiredProbes } from '../src/index.js';

function bare(outcomeStates, probes = []) {
  return {
    kind: 'devTools-snitch',
    headline: `DevTools: ${outcomeStates.devtools}. CDP: ${outcomeStates.cdp}. Movement: ${outcomeStates.movement}.`,
    outcome: {
      devtools: { state: outcomeStates.devtools },
      cdp: { state: outcomeStates.cdp },
      movement: { state: outcomeStates.movement, signature: { pattern: 'none' } },
    },
    probes,
    env: { browser: 'chrome', version: '131.0.0.0', os: 'macOS' },
  };
}

test('gradeRun accepts a list of allowed states and reports the path that missed', () => {
  const signature = bare({ devtools: 'quiet', cdp: 'detected', movement: 'unable' });
  const ok = gradeRun(signature, { 'outcome.cdp.state': 'detected', 'outcome.movement.state': ['unable', 'quiet'] });
  assert.equal(ok.pass, true);
  const bad = gradeRun(signature, { 'outcome.devtools.state': 'detected' });
  assert.equal(bad.pass, false);
  assert.equal(bad.mismatches[0].path, 'outcome.devtools.state');
  assert.equal(bad.mismatches[0].actual, 'quiet');
});

test('a driven session must call out CDP and must not count the console getter as a person', () => {
  const good = bare({ devtools: 'ambiguous', cdp: 'detected', movement: 'quiet' }, [
    { id: 'console-getter', status: 'ambiguous' },
  ]);
  assert.equal(expectDriverSession(good).pass, true);
  const claimed = bare({ devtools: 'detected', cdp: 'detected', movement: 'quiet' }, [
    { id: 'console-getter', status: 'fired' },
  ]);
  assert.equal(expectDriverSession(claimed).pass, false);
  const missed = bare({ devtools: 'quiet', cdp: 'quiet', movement: 'quiet' }, [
    { id: 'console-getter', status: 'quiet' },
  ]);
  assert.equal(expectDriverSession(missed).pass, false);
});

test('a clean closed session fails if it claims DevTools or CDP detected', () => {
  assert.equal(expectCleanSession('closed', bare({ devtools: 'quiet', cdp: 'quiet', movement: 'quiet' })).pass, true);
  assert.equal(expectCleanSession('closed', bare({ devtools: 'detected', cdp: 'quiet', movement: 'quiet' })).pass, false);
  assert.equal(expectCleanSession('auto-open-devtools', bare({ devtools: 'quiet', cdp: 'quiet', movement: 'possible' })).pass, true);
  assert.equal(expectCleanSession('auto-open-devtools', bare({ devtools: 'quiet', cdp: 'quiet', movement: 'quiet' })).pass, false);
});

test('the report counts probe status per browser and stays free of a single boolean', () => {
  const signature = buildSignature({
    probes: [
      { id: 'console-getter', channel: 'devtools', status: 'quiet', counts: true, weight: 0, detail: '', reason: null, measure: {} },
      { id: 'webdriver', channel: 'cdp', status: 'fired', counts: true, weight: 0.9, detail: 'navigator.webdriver is true.', reason: null, measure: {} },
      { id: 'window-delta', channel: 'movement', status: 'unable', counts: false, weight: 0, detail: '', reason: 'no chrome to compare', measure: {} },
      { id: 'resize-jump', channel: 'movement', status: 'unable', counts: false, weight: 0, detail: '', reason: 'no chrome to compare', measure: {} },
      ...retiredProbes(),
    ],
    env: { surface: 'browser', browser: 'firefox', version: '132.0', os: 'Windows', webdriver: true, userAgent: 'Firefox/132' },
    collectedAt: '2026-12-05T00:00:00.000Z',
  });
  const graded = expectDriverSession(signature);
  const report = buildReport([{
    provider: 'browserstack',
    driver: 'cdp',
    caseId: 'driven',
    signature,
    pass: graded.pass,
    mismatches: graded.mismatches,
  }]);
  assert.equal(report.kind, 'devTools-snitch-report');
  assert.equal(report.opened, undefined);
  assert.equal(report.summary.runs, 1);
  assert.equal(report.depth['console-getter']['firefox 132.0 / Windows'].quiet, 1);
  assert.equal(report.depth['error-stack-getter']['firefox 132.0 / Windows'].dead, 1);
  assert.equal(report.channels.cdp['firefox 132.0'].detected, 1);
  assert.equal(report.channels.movement['firefox 132.0'].unable, 1);
  const text = formatReport(report);
  assert.match(text, /driver=cdp/);
  assert.match(text, /Movement: unable/);
  assert.match(text, /cannot confirm that a person opened DevTools/);
});
