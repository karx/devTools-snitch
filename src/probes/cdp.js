import { row } from './shape.js';

/** Own properties only. Prefixes are the ChromeDriver residue; the rest are fixed names. */
export const BINDING_NAMES = [
  '__playwright__binding__',
  '__pwInitScripts',
  '__nightmare',
  '_phantom',
  'callPhantom',
  'domAutomation',
  'domAutomationController',
  '__webdriver_evaluate',
  '__selenium_evaluate',
  '__driver_evaluate',
  '__fxdriver_evaluate',
  '__webdriver_script_fn',
];

export const BINDING_PREFIXES = ['$cdc_', '$wdc_'];

export function classifyWebdriver(webdriver) {
  const base = { id: 'webdriver', channel: 'cdp', label: 'navigator.webdriver', support: 'spec' };
  if (webdriver == null) {
    return row({
      ...base, status: 'unable', counts: false, measure: { webdriver: null },
      reason: 'navigator.webdriver could not be read, so a driver flag could not be judged.',
      detail: 'The webdriver flag is unable.',
    });
  }
  if (webdriver === true) {
    return row({
      ...base, status: 'fired', weight: 0.9, confidence: 'high', measure: { webdriver: true },
      detail: 'navigator.webdriver is true. The browser says a driver is attached.',
    });
  }
  return row({ ...base, status: 'quiet', measure: { webdriver: false }, detail: 'navigator.webdriver is false.' });
}

export function findBindings(win, doc) {
  const found = [];
  for (const target of [win, doc]) {
    if (!target) continue;
    let names = [];
    try { names = Object.getOwnPropertyNames(target); } catch { names = []; }
    for (const name of names) {
      if (BINDING_NAMES.includes(name) || BINDING_PREFIXES.some((p) => name.startsWith(p))) found.push(name);
    }
  }
  return found;
}

export function classifyBindings({ available = true, found = [] } = {}) {
  const base = { id: 'automation-bindings', channel: 'cdp', label: 'Known automation globals', support: 'known-globals' };
  if (!available) {
    return row({
      ...base, status: 'unable', counts: false, measure: { found: [] },
      reason: 'No window to scan for automation globals.',
      detail: 'Automation globals could not be scanned.',
    });
  }
  if (found.length) {
    return row({
      ...base, status: 'fired', weight: 0.85, confidence: 'high', measure: { found },
      detail: `Found ${found.join(', ')}. Those names are left by automation drivers.`,
    });
  }
  return row({ ...base, status: 'quiet', measure: { found: [] }, detail: 'None of the known automation globals are present. Absence does not prove a human.' });
}

/** `hit` is injected. The live probe is in the detector. This row does not count. */
export function classifyPrepareStack({ available = true, hit = null, error = null } = {}) {
  const base = { id: 'prepare-stack', channel: 'cdp', label: 'Error.prepareStackTrace ran while logging', support: 'unconfirmed', counts: false };
  if (!available) {
    return row({ ...base, status: 'unable', reason: 'Error.prepareStackTrace cannot be installed here.', detail: 'The stack-format probe could not run.' });
  }
  if (error) return row({ ...base, status: 'unable', reason: error, detail: 'The stack-format probe failed.' });
  if (hit == null) {
    return row({ ...base, status: 'unable', reason: 'The stack-format probe has not run yet.', detail: 'No stack-format sample yet.' });
  }
  if (hit) {
    return row({
      ...base, status: 'fired', measure: { hit: true },
      detail: 'Error.prepareStackTrace ran while logging. That is an inspector formatting a stack: an open console or a CDP client. Not counted until a lab separates those cases.',
      reason: 'unconfirmed: inspector formatted a stack',
    });
  }
  return row({ ...base, status: 'quiet', measure: { hit: false }, detail: 'Error.prepareStackTrace did not run while logging. Not counted; the quiet result is unconfirmed as a CDP tell.' });
}

export function classifyStringError({ enabled = false, filename = null, sawEvent = false, error = null, pending = false } = {}) {
  const base = { id: 'string-error-url', channel: 'cdp', label: 'Uncaught string-compiled error source URL', support: 'unconfirmed', counts: false };
  if (!enabled) {
    return row({
      ...base, status: 'off', measure: { enabled: false },
      reason: 'off: throws an uncaught error',
      detail: 'The string-compiled error probe is off. Enable with stringErrorProbe: true. It is recorded and not counted.',
    });
  }
  if (error) return row({ ...base, status: 'unable', reason: error, detail: 'The string-compiled error probe could not run.' });
  if (pending) {
    return row({
      ...base, status: 'unable', measure: { enabled: true, pending: true },
      reason: 'The string-compiled error probe has not finished.',
      detail: 'No source-URL sample yet.',
    });
  }
  if (!sawEvent) {
    return row({
      ...base, status: 'unable', measure: { enabled: true, sawEvent: false },
      reason: 'The throw produced no error event, so the source URL could not be judged.',
      detail: 'No error event from the string-compiled throw.',
    });
  }
  const empty = !filename;
  if (!empty) {
    return row({
      ...base, status: 'quiet', measure: { enabled: true, filename, empty: false },
      detail: `The error event filename was ${filename}. An empty filename is the tell, so this observation is not that tell. Not counted.`,
    });
  }
  return row({
    ...base, status: 'fired', measure: { enabled: true, filename: '', empty: true },
    detail: 'The error event had an empty filename. Write-ups treat that as Runtime.enable. Not counted until a lab confirms it stays quiet with DevTools closed and no driver.',
    reason: 'unconfirmed: empty error filename',
  });
}
