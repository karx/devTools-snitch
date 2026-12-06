import { REGISTRY_VERSION, VERSION } from './version.js';

function getPath(obj, path) {
  return path.split('.').reduce((cur, key) => (cur == null ? undefined : cur[key]), obj);
}

/**
 * Compare a signature to an expected map.
 * Values may be a string or an array of allowed strings.
 * Paths are dotted, for example `outcome.cdp.state`.
 */
export function gradeRun(signature, expected) {
  const mismatches = [];
  for (const [path, exp] of Object.entries(expected || {})) {
    const actual = getPath(signature, path);
    const ok = Array.isArray(exp) ? exp.includes(actual) : actual === exp;
    if (!ok) mismatches.push({ path, expected: exp, actual });
  }
  return { pass: mismatches.length === 0, mismatches };
}

/**
 * What a remote driver session is allowed to claim.
 * BrowserStack, Playwright and Puppeteer attach a client, so CDP must be
 * detected, and the console getter must not be counted as a person.
 */
export function expectDriverSession(signature) {
  const graded = gradeRun(signature, { 'outcome.cdp.state': 'detected' });
  const getter = signature.probes?.find((p) => p.id === 'console-getter');
  if (getter && getter.status === 'fired') {
    graded.mismatches.push({
      path: 'probes.console-getter.status',
      expected: 'ambiguous or quiet, not fired as a person',
      actual: getter.status,
    });
    graded.pass = false;
  }
  return graded;
}

/**
 * Clean Chrome, no driver. DevTools closed: do not claim a person or a driver.
 * DevTools forced open with the browser flag: movement or DevTools must show.
 */
export function expectCleanSession(caseId, signature) {
  if (caseId === 'closed') {
    return gradeRun(signature, {
      'outcome.cdp.state': ['quiet', 'possible'],
      'outcome.devtools.state': ['quiet', 'possible', 'unable', 'ambiguous'],
    });
  }
  if (caseId === 'auto-open-devtools') {
    const devtools = signature.outcome?.devtools?.state;
    const movement = signature.outcome?.movement?.state;
    const ok = devtools === 'detected' || devtools === 'possible' || movement === 'detected' || movement === 'possible';
    return {
      pass: ok,
      mismatches: ok ? [] : [{
        path: 'outcome',
        expected: 'devtools or movement at least possible',
        actual: { devtools, movement, headline: signature.headline },
      }],
    };
  }
  return { pass: false, mismatches: [{ path: 'caseId', expected: 'closed or auto-open-devtools', actual: caseId }] };
}

function probeStatuses(signature) {
  const counts = {};
  for (const probe of signature.probes || []) {
    counts[probe.id] = probe.status;
  }
  return counts;
}

/**
 * @param {object[]} sessions  { provider, driver, browser, browserVersion, os, osVersion, caseId, signature, pass, mismatches }
 * @param {object} [opts]
 */
export function buildReport(sessions, { generatedAt = new Date().toISOString(), libraryVersion = VERSION, registry = REGISTRY_VERSION } = {}) {
  const runs = (sessions || []).map((session) => {
    const env = session.signature?.env || {};
    return {
      provider: session.provider,
      driver: session.driver,
      caseId: session.caseId,
      browser: session.browser || env.browser,
      browserVersion: session.browserVersion || env.version,
      os: session.os || env.os,
      osVersion: session.osVersion || null,
      pass: session.pass,
      mismatches: session.mismatches || [],
      headline: session.signature?.headline || '',
      outcome: session.signature ? {
        devtools: session.signature.outcome.devtools.state,
        cdp: session.signature.outcome.cdp.state,
        movement: session.signature.outcome.movement.state,
        movementPattern: session.signature.outcome.movement.signature?.pattern ?? null,
      } : null,
      probes: probeStatuses(session.signature || {}),
    };
  });

  const depth = {};
  for (const run of runs) {
    const key = `${run.browser} ${run.browserVersion || 'unknown'} / ${run.os || 'unknown'}`;
    for (const [id, status] of Object.entries(run.probes)) {
      depth[id] ??= {};
      depth[id][key] ??= {};
      depth[id][key][status] = (depth[id][key][status] || 0) + 1;
    }
  }

  const byChannel = {};
  for (const name of ['devtools', 'cdp', 'movement']) {
    byChannel[name] = {};
    for (const run of runs) {
      const state = run.outcome?.[name] || 'missing';
      const key = `${run.browser} ${run.browserVersion || 'unknown'}`;
      byChannel[name][key] ??= {};
      byChannel[name][key][state] = (byChannel[name][key][state] || 0) + 1;
    }
  }

  return {
    kind: 'devTools-snitch-report',
    libraryVersion,
    registry,
    generatedAt,
    note: 'Rows with driver "cdp" or "webdriver" measure a remotely driven browser. They can confirm that CDP is called out. They cannot confirm that a person opened DevTools. Rows with driver "none" are the clean-browser lab.',
    summary: {
      runs: runs.length,
      passed: runs.filter((r) => r.pass).length,
      failed: runs.filter((r) => r.pass === false).length,
    },
    channels: byChannel,
    depth,
    runs,
  };
}

export function formatReport(report) {
  const lines = [
    `devTools-snitch ${report.libraryVersion}  registry ${report.registry}`,
    `${report.summary.passed}/${report.summary.runs} runs passed`,
    report.note,
    '',
  ];
  for (const run of report.runs) {
    const mark = run.pass == null ? '-' : run.pass ? 'pass' : 'FAIL';
    lines.push(`${mark}  ${run.provider}  ${run.browser} ${run.browserVersion}  ${run.os || ''}  ${run.caseId}  driver=${run.driver}`);
    lines.push(`     ${run.headline}`);
    for (const mismatch of run.mismatches) {
      lines.push(`     mismatch ${mismatch.path}: expected ${JSON.stringify(mismatch.expected)} actual ${JSON.stringify(mismatch.actual)}`);
    }
  }
  lines.push('', 'Depth (probe → browser → status counts)');
  for (const [id, browsers] of Object.entries(report.depth)) {
    const bits = Object.entries(browsers).map(([browser, counts]) => `${browser} ${JSON.stringify(counts)}`);
    lines.push(`${id}: ${bits.join(' | ')}`);
  }
  return lines.join('\n');
}
