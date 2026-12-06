/**
 * Prints three signatures from injected measurements. No browser, nothing sent.
 *   node examples/read-signature.mjs
 */
import {
  buildSignature, windowDelta, ResizeTracker, classifyConsoleGetter, classifyShortcut,
  classifyConsoleTiming, classifyDebuggerTiming, classifyWebdriver, classifyBindings,
  classifyPrepareStack, classifyStringError, retiredProbes,
} from '../src/index.js';

const env = {
  surface: 'browser', userAgent: 'Chrome/131', browser: 'chrome', version: '131.0.0.0', os: 'macOS', webdriver: false, touch: false,
};
const desktop = (o = {}) => ({ outerW: 1500, outerH: 950, innerW: 1500, innerH: 863, dpr: 1, touch: false, baseline: { dw: 0, dh: 87, dpr: 1 }, ...o });

function make(overrides = {}) {
  const tracker = new ResizeTracker(desktop());
  if (overrides.resize) tracker.update(desktop(overrides.resize));
  return buildSignature({
    collectedAt: '2026-12-05T00:00:00.000Z',
    env: { ...env, ...(overrides.env || {}) },
    probes: [
      windowDelta(desktop(overrides.window || {})),
      tracker.result(),
      classifyConsoleGetter(overrides.getter || { calls: 4, reads: 4 }),
      classifyShortcut(overrides.shortcut || ''),
      classifyConsoleTiming({ enabled: false }),
      classifyDebuggerTiming({ enabled: false }),
      classifyWebdriver(overrides.webdriver ?? false),
      classifyBindings({ available: true, found: overrides.found || [] }),
      classifyPrepareStack({ hit: false }),
      classifyStringError({ enabled: false }),
      ...retiredProbes(),
    ],
  });
}

const cases = {
  'nothing fired': make(),
  'dock grew 555 px': make({ window: { innerW: 945 } }),
  'driver attached': make({ webdriver: true, getter: { calls: 4, reads: 8, automation: true }, env: { webdriver: true } }),
  'touch, movement unable': make({ window: { touch: true, innerW: 390 }, resize: { touch: true, innerW: 390 } }),
};

for (const [name, sig] of Object.entries(cases)) {
  console.log(`\n# ${name}\n${sig.headline}`);
  console.log(JSON.stringify({
    outcome: {
      devtools: sig.outcome.devtools.state,
      cdp: sig.outcome.cdp.state,
      movement: sig.outcome.movement.state,
      movementSignature: sig.outcome.movement.signature,
    },
  }, null, 2));
}
