import { row } from './shape.js';

export const TABLE_MS = 2;
export const DEBUGGER_MS = 150;

/**
 * Closed Chrome reads Error.name once per console call. An open console reads
 * it again to render the entry. Under automation the extra read is real and
 * still not evidence of a person, so the row is ambiguous and does not count.
 */
export function classifyConsoleGetter({ calls = 0, reads = 0, automation = false, available = true } = {}) {
  const base = { id: 'console-getter', channel: 'devtools', label: 'Console read a getter twice', support: 'chrome-156' };
  const excess = reads - calls;
  const measure = { calls, reads, excess };
  if (!available) {
    return row({ ...base, status: 'unable', counts: false, measure, reason: 'console.debug is missing, so the console probe could not run.', detail: 'The console probe could not run.' });
  }
  if (calls === 0) {
    return row({ ...base, status: 'unable', counts: false, measure, reason: 'The console probe has not run yet, so an open console could not be judged.', detail: 'No console probe sample yet.' });
  }
  if (excess > 0 && automation) {
    return row({
      ...base, status: 'ambiguous', counts: false, weight: 0, measure,
      reason: 'A console client rendered the probe, and navigator.webdriver is true. A CDP session does that too, so this is not read as a person opening DevTools.',
      detail: `Console rendered a logged object (${reads} reads for ${calls} logs) while a driver was attached.`,
    });
  }
  if (excess > 0) {
    return row({
      ...base, status: 'fired', weight: 0.7, confidence: 'high', measure,
      detail: `Console rendered a logged object (${reads} reads for ${calls} logs). In Chrome that second read is an open DevTools console, docked or not.`,
    });
  }
  return row({ ...base, status: 'quiet', measure, detail: 'One read per log, which in Chrome 156 is a closed console.' });
}

export function classifyConsoleTiming({ enabled = false, ms = null } = {}) {
  const base = { id: 'console-timing', channel: 'devtools', label: 'console.table render time', support: 'opt-in' };
  if (!enabled) {
    return row({
      ...base, status: 'off', counts: false, measure: { enabled: false, thresholdMs: TABLE_MS },
      reason: 'off: prints a table into the console',
      detail: 'console.table timing is off. Enable with consoleTiming: true.',
    });
  }
  if (ms == null) {
    return row({ ...base, status: 'unable', counts: false, measure: { enabled: true, thresholdMs: TABLE_MS }, reason: 'The table probe has not finished.', detail: 'console.table timing has no sample yet.' });
  }
  const fired = ms > TABLE_MS;
  return row({
    ...base, status: fired ? 'fired' : 'quiet', weight: fired ? 0.6 : 0, confidence: fired ? 'medium' : null,
    measure: { enabled: true, ms, thresholdMs: TABLE_MS },
    detail: fired ? `console.table took ${ms} ms. A closed console is near 0 ms.` : `console.table took ${ms} ms, within the closed-console range.`,
  });
}

export function classifyDebuggerTiming({ enabled = false, ms = null, error = null } = {}) {
  const base = { id: 'debugger-timing', channel: 'devtools', label: 'Debugger pause in a worker', support: 'opt-in' };
  if (!enabled) {
    return row({
      ...base, status: 'off', counts: false, measure: { enabled: false, thresholdMs: DEBUGGER_MS },
      reason: 'off: pauses a worker on a debugger statement',
      detail: 'Worker debugger timing is off. Enable with debuggerProbe: true. It runs once, not in a loop.',
    });
  }
  if (error) {
    return row({ ...base, status: 'unable', counts: false, measure: { enabled: true }, reason: error, detail: 'The worker debugger probe could not start.' });
  }
  if (ms == null) {
    return row({ ...base, status: 'unable', counts: false, measure: { enabled: true, thresholdMs: DEBUGGER_MS }, reason: 'The worker has not reported a time yet.', detail: 'Debugger timing has no sample yet.' });
  }
  const fired = ms > DEBUGGER_MS;
  return row({
    ...base, status: fired ? 'fired' : 'quiet', weight: fired ? 0.85 : 0, confidence: fired ? 'high' : null,
    measure: { enabled: true, pausedMs: Math.round(ms), thresholdMs: DEBUGGER_MS },
    detail: fired
      ? `A worker's debugger statement paused ${Math.round(ms)} ms. Breakpoints are on, and a debugger is attached.`
      : `A worker's debugger statement returned in ${Math.round(ms)} ms, which is a no-op.`,
  });
}
