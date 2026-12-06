import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSignature, windowDelta, ResizeTracker, classifyConsoleGetter, classifyShortcut,
  classifyConsoleTiming, classifyDebuggerTiming, classifyWebdriver, classifyBindings,
  classifyPrepareStack, classifyStringError, retiredProbes, THRESHOLDS,
} from '../src/index.js';

const env = {
  surface: 'browser', userAgent: 'Chrome/131', browser: 'chrome', version: '131.0.0.0', os: 'macOS',
  webdriver: false, touch: false, reason: null,
};

const desktop = (o = {}) => ({ outerW: 1500, outerH: 950, innerW: 1500, innerH: 863, dpr: 1, touch: false, baseline: { dw: 0, dh: 87, dpr: 1 }, ...o });

function signature(overrides = {}) {
  const tracker = new ResizeTracker(desktop());
  if (overrides.resize) tracker.update(desktop(overrides.resize));
  const probes = [
    windowDelta(desktop(overrides.window || {})),
    tracker.result(),
    classifyConsoleGetter(overrides.getter || { calls: 4, reads: 4, automation: false }),
    classifyShortcut(overrides.shortcut || '', { listening: overrides.listening !== false }),
    classifyConsoleTiming({ enabled: false }),
    classifyDebuggerTiming(overrides.debugger || { enabled: false }),
    classifyWebdriver(overrides.webdriver ?? false),
    classifyBindings(overrides.bindings || { available: true, found: [] }),
    classifyPrepareStack(overrides.prepare || { hit: false }),
    classifyStringError({ enabled: false }),
    ...retiredProbes(),
  ];
  return buildSignature({ probes, env: { ...env, ...(overrides.env || {}) }, collectedAt: '2026-12-05T00:00:00.000Z', elapsedMs: 10 });
}

test('the signature is an object with three questions and no boolean verdict', () => {
  const sig = signature();
  assert.equal(sig.kind, 'devTools-snitch');
  assert.equal(sig.opened, undefined);
  assert.equal(sig.isOpen, undefined);
  assert.equal(sig.detected, undefined);
  assert.deepEqual(Object.keys(sig.outcome), ['devtools', 'cdp', 'movement']);
  for (const channel of Object.values(sig.outcome)) {
    assert.equal(typeof channel.question, 'string');
    assert.match(channel.state, /^(detected|possible|quiet|unable|ambiguous)$/);
  }
  assert.equal(sig.outcome.devtools.state, 'quiet');
  assert.equal(sig.outcome.cdp.state, 'quiet');
  assert.equal(sig.outcome.movement.state, 'quiet');
  assert.equal(sig.outcome.movement.signature.pattern, 'none');
  assert.match(sig.headline, /Not run: console-timing/);
  assert.match(sig.headline, /debugger-timing/);
  assert.equal(sig.retired.map((p) => p.id).sort().join(','), 'element-id-getter,error-stack-getter,tostring-getter');
});

test('a dock that grows during the page is a movement signature, not by itself DevTools', () => {
  const sig = signature({ window: { innerW: 945 } });
  assert.equal(sig.outcome.movement.state, 'detected');
  assert.equal(sig.outcome.movement.signature.pattern, 'gap-grew');
  assert.equal(sig.outcome.movement.signature.growthPx, 555);
  assert.equal(sig.outcome.devtools.state, 'quiet');
  assert.match(sig.headline, /Movement: detected/);
  assert.match(sig.headline, /555 px/);
});

test('a gap that was already large is possible, and the signature says it is not enough', () => {
  const sig = signature({ window: { innerW: 945, baseline: { dw: 555, dh: 87, dpr: 1 } } });
  assert.equal(sig.outcome.movement.state, 'possible');
  assert.equal(sig.outcome.movement.confidence, 'low');
  assert.ok(sig.outcome.movement.score < THRESHOLDS.movement);
  assert.match(sig.outcome.movement.summary, /not enough/);
  assert.match(sig.headline, /Movement: possible/);
});

test('an open console is DevTools detected, with movement still quiet', () => {
  const sig = signature({ getter: { calls: 5, reads: 10, automation: false } });
  assert.equal(sig.outcome.devtools.state, 'detected');
  assert.equal(sig.outcome.devtools.confidence, 'high');
  assert.deepEqual(sig.outcome.devtools.evidence, ['console-getter']);
  assert.equal(sig.outcome.movement.state, 'quiet');
  assert.match(sig.headline, /DevTools: detected/);
});

test('a shortcut alone is possible, not detected', () => {
  const sig = signature({ shortcut: 'F12' });
  assert.equal(sig.outcome.devtools.state, 'possible');
  assert.match(sig.outcome.devtools.summary, /F12/);
  assert.match(sig.outcome.devtools.summary, /not enough/);
});

test('webdriver is CDP detected, and the console read is not counted as a person', () => {
  const sig = signature({
    getter: { calls: 5, reads: 10, automation: true },
    webdriver: true,
    env: { webdriver: true },
  });
  assert.equal(sig.outcome.cdp.state, 'detected');
  assert.equal(sig.outcome.devtools.state, 'ambiguous');
  assert.match(sig.headline, /CDP: detected/);
  assert.match(sig.headline, /DevTools: ambiguous/);
  assert.match(sig.headline, /not read as a person/);
  const getter = sig.probes.find((p) => p.id === 'console-getter');
  assert.equal(getter.status, 'ambiguous');
});

test('touch movement is unable and the reason is in the headline', () => {
  const sig = signature({ window: { touch: true, innerW: 390 }, resize: { touch: true, innerW: 390 } });
  assert.equal(sig.outcome.movement.state, 'unable');
  assert.equal(sig.outcome.movement.signature, null);
  assert.match(sig.headline, /Movement: unable/);
  assert.match(sig.headline, /no chrome to compare/);
});

test('a stack-format hit is recorded and does not move CDP on its own', () => {
  const sig = signature({ prepare: { hit: true } });
  assert.equal(sig.outcome.cdp.state, 'quiet');
  assert.match(sig.headline, /Recorded, not counted: prepare-stack/);
});

test('before any probe can run, the channel says unable instead of quiet', () => {
  const probes = [
    windowDelta({ error: 'No window to measure.' }),
    new ResizeTracker({ error: 'No window to measure.' }).update({ error: 'No window to measure.' }),
    classifyConsoleGetter({ calls: 0, reads: 0 }),
    classifyShortcut('', { listening: false }),
    classifyConsoleTiming({ enabled: false }),
    classifyDebuggerTiming({ enabled: false }),
    classifyWebdriver(null),
    classifyBindings({ available: false }),
    classifyPrepareStack({ hit: null }),
    classifyStringError({ enabled: false }),
    ...retiredProbes(),
  ];
  const sig = buildSignature({ probes, env: { surface: 'unable', reason: 'No window or navigator', browser: 'unknown', version: null, os: 'unknown', webdriver: null }, collectedAt: '2026-12-05T00:00:00.000Z' });
  assert.equal(sig.outcome.devtools.state, 'unable');
  assert.equal(sig.outcome.cdp.state, 'unable');
  assert.equal(sig.outcome.movement.state, 'unable');
  assert.match(sig.headline, /DevTools: unable/);
  assert.match(sig.headline, /CDP: unable/);
  assert.match(sig.headline, /Movement: unable/);
});
