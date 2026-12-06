import { readEnv, readWindow } from './env.js';
import { classifyConsoleGetter, classifyConsoleTiming, classifyDebuggerTiming } from './probes/console.js';
import { classifyBindings, classifyPrepareStack, classifyStringError, classifyWebdriver, findBindings } from './probes/cdp.js';
import { ResizeTracker, windowDelta } from './probes/movement.js';
import { retiredProbes } from './probes/retired.js';
import { classifyShortcut, matchShortcut } from './probes/shortcut.js';
import { buildSignature } from './signature.js';

const DEBUGGER_WORKER = `self.onmessage=()=>{const t0=performance.now();debugger;self.postMessage({ms:performance.now()-t0})};`;

/**
 * @param {object} [o]
 * @param {(signature) => void} [o.onSignature]  called when a probe status changes
 * @param {number} [o.intervalMs=1000]
 * @param {boolean} [o.debuggerProbe=false]      one worker `debugger` statement
 * @param {boolean} [o.consoleTiming=false]      one console.table timing sample
 * @param {boolean} [o.stringErrorProbe=false]   one uncaught string-compiled error
 * @param {() => object} [o.read]                replaces window measurements
 * @param {boolean|null} [o.automation]          replaces navigator.webdriver
 * @param {() => string[]} [o.bindings]          replaces the global scan
 * @param {() => {hit?: boolean, error?: string}} [o.prepareStack]
 * @param {Window} [o.window]
 * @param {Document} [o.document]
 * @param {Navigator} [o.navigator]
 */
export function createDetector(o = {}) {
  const win = () => o.window || globalThis.window;
  const doc = () => o.document || globalThis.document;
  const nav = () => o.navigator || globalThis.navigator;
  const read = o.read || (() => readWindow(win(), nav()));
  const intervalMs = o.intervalMs ?? 1000;

  const readSafe = () => {
    try { return read(); }
    catch (e) { return { error: String(e?.message || e) }; }
  };

  const start0 = readSafe();
  const baseline = start0.error
    ? { dw: 0, dh: 0, dpr: 1 }
    : { dw: Math.round(start0.outerW - start0.innerW), dh: Math.round(start0.outerH - start0.innerH), dpr: start0.dpr || 1 };
  const tracker = new ResizeTracker(start0);
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const getter = { calls: 0, reads: 0, available: true };
  const keys = { last: '' };
  const table = { enabled: !!o.consoleTiming, ms: null };
  const dbg = { enabled: !!o.debuggerProbe, ms: null, error: null };
  const prepare = { available: true, hit: null, done: false, error: null };
  const bindings = { available: true, found: [] };
  const stringError = { sawEvent: false, filename: null, error: null, done: !o.stringErrorProbe };
  let timer = 0;
  let polls = 0;
  let current = null;
  let lastKey = '';
  let listening = false;
  let bindingsScanned = false;

  function automationFlag(env) {
    if (o.automation === true || o.automation === false) return o.automation;
    return env.webdriver === true;
  }

  function webdriverValue(env) {
    if (o.automation === true || o.automation === false) return o.automation;
    return env.webdriver;
  }

  function snapshot() {
    const sample = readSafe();
    if (!tracker.seen) tracker.update(sample);
    if (!bindingsScanned) scanBindings();
    const env = readEnv({ window: win(), navigator: nav() });
    if (o.automation === true || o.automation === false) env.webdriver = o.automation;
    const probes = [
      windowDelta({ ...sample, baseline }),
      tracker.result(),
      classifyConsoleGetter({ calls: getter.calls, reads: getter.reads, automation: automationFlag(env), available: getter.available }),
      classifyShortcut(keys.last, { listening }),
      classifyConsoleTiming({ enabled: table.enabled, ms: table.ms }),
      classifyDebuggerTiming({ enabled: dbg.enabled, ms: dbg.ms, error: dbg.error }),
      classifyWebdriver(webdriverValue(env)),
      classifyBindings(bindings),
      classifyPrepareStack({ available: prepare.available, hit: prepare.done ? prepare.hit : null, error: prepare.error }),
      classifyStringError({
        enabled: !!o.stringErrorProbe,
        filename: stringError.filename,
        sawEvent: stringError.sawEvent,
        error: stringError.error,
        pending: !!o.stringErrorProbe && !stringError.done,
      }),
      ...retiredProbes(),
    ];
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return buildSignature({
      probes,
      env,
      elapsedMs: now - startedAt,
      meta: { polls, intervalMs },
    });
  }

  function check(reason) {
    const signature = snapshot();
    signature.meta.reason = reason;
    const key = signature.probes.map((p) => `${p.id}:${p.status}:${p.weight}`).join('|');
    if (!current || key !== current.meta.key) {
      signature.meta.key = key;
      current = signature;
      o.onSignature?.(signature);
    } else {
      signature.meta.key = key;
      current = signature;
    }
    return signature;
  }

  function logProbes() {
    const c = globalThis.console;
    if (!c?.debug) { getter.available = false; return; }
    const err = new Error('devTools-snitch console probe');
    Object.defineProperty(err, 'name', {
      configurable: true,
      get() {
        getter.reads += 1;
        if (getter.reads > getter.calls) queueMicrotask(() => check('getter'));
        return 'Error';
      },
    });
    getter.calls += 1;
    c.debug('[devTools-snitch] console probe', err);
  }

  function runPrepare() {
    if (o.prepareStack) {
      try {
        const result = o.prepareStack() || {};
        prepare.hit = !!result.hit;
        prepare.error = result.error || null;
        prepare.available = result.available !== false;
      } catch (e) {
        prepare.error = String(e?.message || e);
      }
      prepare.done = true;
      return;
    }
    const c = globalThis.console;
    if (typeof Error === 'undefined' || !c?.debug) {
      prepare.available = false;
      prepare.done = true;
      return;
    }
    const prev = Error.prepareStackTrace;
    let hit = false;
    try {
      Error.prepareStackTrace = () => { hit = true; return ''; };
      c.debug('[devTools-snitch] stack probe', new Error('stack-probe'));
      prepare.hit = hit;
    } catch (e) {
      prepare.error = String(e?.message || e);
    } finally {
      Error.prepareStackTrace = prev;
      prepare.done = true;
    }
  }

  function scanBindings() {
    bindingsScanned = true;
    if (o.bindings) {
      bindings.available = true;
      bindings.found = o.bindings() || [];
      return;
    }
    const w = win();
    if (!w) { bindings.available = false; bindings.found = []; return; }
    bindings.available = true;
    bindings.found = findBindings(w, doc());
  }

  function runStringError() {
    if (!o.stringErrorProbe) return;
    const w = win();
    if (!w?.addEventListener) {
      stringError.error = 'No window error events, so the source URL could not be judged.';
      stringError.done = true;
      return;
    }
    const onError = (event) => {
      stringError.sawEvent = true;
      stringError.filename = event.filename || '';
      stringError.done = true;
      w.removeEventListener('error', onError);
      event.preventDefault?.();
      check('string-error');
    };
    w.addEventListener('error', onError);
    setTimeout(() => {
      try {
        const schedule = new Function('setTimeout(function () { throw new Error("devTools-snitch probe"); }, 0)');
        schedule();
      } catch (e) {
        stringError.error = String(e?.message || e);
        stringError.done = true;
        w.removeEventListener('error', onError);
        check('string-error');
      }
      setTimeout(() => {
        if (!stringError.done) { stringError.done = true; check('string-error'); }
      }, 80);
    }, 0);
  }

  function tableProbe() {
    const c = globalThis.console;
    if (!table.enabled || !c?.table) {
      if (table.enabled) table.ms = null;
      return;
    }
    const rows = Array.from({ length: 100 }, (_, i) => Object.fromEntries(Array.from({ length: 20 }, (__, j) => [`k${j}`, i * j])));
    const t0 = performance.now();
    c.table(rows);
    table.ms = +(performance.now() - t0).toFixed(2);
    check('table');
  }

  function debuggerProbe() {
    if (!dbg.enabled) return;
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
      dbg.error = 'Worker or Blob is missing, so the debugger pause could not be timed.';
      return;
    }
    try {
      const url = URL.createObjectURL(new Blob([DEBUGGER_WORKER], { type: 'text/javascript' }));
      const worker = new Worker(url);
      worker.onmessage = (e) => {
        dbg.ms = e.data?.ms ?? null;
        URL.revokeObjectURL(url);
        worker.terminate();
        check('debugger');
      };
      worker.onerror = () => {
        dbg.error = 'The debugger worker failed to start.';
        URL.revokeObjectURL(url);
        worker.terminate();
        check('debugger');
      };
      worker.postMessage('go');
    } catch (e) {
      dbg.error = String(e?.message || e);
    }
  }

  const onResize = () => { tracker.update(readSafe()); check('resize'); };
  const onKey = (e) => {
    const chord = matchShortcut(e);
    if (chord && chord !== lastKey) { keys.last = chord; lastKey = chord; check('keydown'); }
  };

  return {
    start() {
      listening = true;
      const w = win();
      w?.addEventListener?.('resize', onResize);
      w?.addEventListener?.('keydown', onKey, true);
      scanBindings();
      runPrepare();
      logProbes();
      runStringError();
      if (table.enabled) setTimeout(tableProbe, 300);
      debuggerProbe();
      const d = doc();
      timer = setInterval(() => {
        if (d && d.visibilityState && d.visibilityState !== 'visible') return;
        polls += 1;
        if (polls % 3 === 1) logProbes();
        tracker.update(readSafe());
        check('poll');
      }, intervalMs);
      return check('start');
    },
    stop() {
      clearInterval(timer);
      const w = win();
      w?.removeEventListener?.('resize', onResize);
      w?.removeEventListener?.('keydown', onKey, true);
    },
    signature() { return current || snapshot(); },
    check,
  };
}
