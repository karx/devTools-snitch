import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createDetector } from '../src/index.js';

const sample = { outerW: 1500, outerH: 950, innerW: 1500, innerH: 863, dpr: 1, touch: false };

const fakeWindow = {
  addEventListener() {},
  removeEventListener() {},
  outerWidth: 1500, outerHeight: 950, innerWidth: 1500, innerHeight: 863, devicePixelRatio: 1,
  matchMedia: () => ({ matches: false }),
};
const fakeNavigator = {
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  webdriver: false,
  maxTouchPoints: 0,
  language: 'en',
};
const fakeDocument = { visibilityState: 'visible' };

function withConsole(debug, fn) {
  const prev = console.debug;
  console.debug = debug;
  return Promise.resolve(fn()).finally(() => { console.debug = prev; });
}

function detector(extra = {}) {
  return createDetector({
    read: () => ({ ...sample }),
    window: fakeWindow,
    navigator: fakeNavigator,
    document: fakeDocument,
    prepareStack: () => ({ hit: false }),
    bindings: () => [],
    intervalMs: 60_000,
    ...extra,
  });
}

describe('detector wiring', { concurrency: 1 }, () => {
  test('before start, probes that have not run are unable', () => {
    const sig = detector({ automation: false }).signature();
    assert.equal(sig.outcome.devtools.state, 'unable');
    assert.equal(sig.probes.find((p) => p.id === 'console-getter').status, 'unable');
    assert.equal(sig.probes.find((p) => p.id === 'shortcut').status, 'unable');
    assert.equal(sig.opened, undefined);
  });

  test('a closed console stays quiet and does not claim DevTools', async () => {
    await withConsole((_message, err) => { if (err) void err.name; }, () => {
      const seen = [];
      const instance = detector({ automation: false, onSignature: (sig) => seen.push(sig.outcome.devtools.state) });
      instance.start();
      instance.stop();
      const sig = instance.signature();
      assert.equal(sig.outcome.devtools.state, 'quiet');
      assert.equal(sig.outcome.cdp.state, 'quiet');
      assert.equal(sig.probes.find((p) => p.id === 'console-getter').measure.excess, 0);
      assert.ok(seen.includes('quiet'));
    });
  });

  test('an extra console read detects DevTools; webdriver makes that read ambiguous and CDP detected', async () => {
    await withConsole((_message, err) => { if (err) { void err.name; void err.name; } }, async () => {
      const openDetector = detector({ automation: false });
      openDetector.start();
      openDetector.stop();
      await new Promise((resolve) => setImmediate(resolve));
      const open = openDetector.signature();
      assert.equal(open.outcome.devtools.state, 'detected');
      assert.equal(open.outcome.cdp.state, 'quiet');
    });
    await withConsole((_message, err) => { if (err) { void err.name; void err.name; } }, () => {
      const driven = detector({ automation: true });
      driven.start();
      driven.stop();
      const sig = driven.signature();
      assert.equal(sig.outcome.devtools.state, 'ambiguous');
      assert.equal(sig.outcome.cdp.state, 'detected');
      assert.match(sig.headline, /CDP: detected/);
    });
  });
});
