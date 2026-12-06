import test from 'node:test';
import assert from 'node:assert/strict';
import {
  windowDelta, ResizeTracker, DELTA_GROWTH, JUMP_MIN, matchShortcut, classifyShortcut,
  classifyConsoleGetter, classifyConsoleTiming, classifyDebuggerTiming,
  classifyWebdriver, classifyBindings, classifyPrepareStack, classifyStringError, findBindings,
  parseUserAgent,
} from '../src/index.js';

const win = (o = {}) => ({ outerW: 1500, outerH: 950, innerW: 1500, innerH: 863, dpr: 1, touch: false, baseline: { dw: 0, dh: 87, dpr: 1 }, ...o });

test('window delta stays quiet for a normal window', () => {
  const r = windowDelta(win());
  assert.equal(r.status, 'quiet');
  assert.equal(r.measure.growth, 0);
  assert.equal(r.measure.pattern, 'none');
});

test('window delta: docking on the right fires as gap-grew', () => {
  const r = windowDelta(win({ innerW: 945 }));
  assert.equal(r.status, 'fired');
  assert.equal(r.weight, 0.6);
  assert.equal(r.measure.pattern, 'gap-grew');
  assert.match(r.detail, /555 px/);
});

test('window delta: already open at load is a weak fire, not growth', () => {
  const r = windowDelta(win({ innerW: 945, baseline: { dw: 555, dh: 87, dpr: 1 } }));
  assert.equal(r.status, 'fired');
  assert.equal(r.weight, 0.4);
  assert.equal(r.measure.pattern, 'gap-already-large');
});

test('window delta: a small drift is quiet', () => {
  assert.equal(windowDelta(win({ innerW: 1500 - (DELTA_GROWTH - 20) })).status, 'quiet');
});

test('window delta: zoom is divided out, and a real dock on top of zoom is down-weighted', () => {
  const zoomed = windowDelta(win({ innerW: 1000, innerH: 575, dpr: 1.5 }));
  assert.equal(zoomed.status, 'quiet');
  assert.equal(zoomed.measure.zoomSinceLoad, 1.5);
  const both = windowDelta(win({ innerW: 600, innerH: 575, dpr: 1.5 }));
  assert.equal(both.status, 'fired');
  assert.equal(both.weight, 0.2);
  assert.match(both.detail, /zoom/);
});

test('window delta: touch and a tiny window are unable, not a guess', () => {
  assert.equal(windowDelta(win({ touch: true, innerW: 300 })).status, 'unable');
  assert.match(windowDelta(win({ innerW: 400 })).reason, /no chrome to compare/);
});

test('resize tracker: viewport shrinks while the outer window holds still', () => {
  const t = new ResizeTracker(win());
  assert.equal(t.update(win()).status, 'quiet');
  const r = t.update(win({ innerW: 945 }));
  assert.equal(r.status, 'fired');
  assert.equal(r.weight, 0.5);
  assert.equal(r.measure.pattern, 'viewport-shrank');
  assert.ok(r.measure.shrinkW >= JUMP_MIN);
});

test('resize tracker: dragging the window resets the shrink', () => {
  const t = new ResizeTracker(win());
  const r = t.update(win({ outerW: 900, innerW: 900 }));
  assert.equal(r.status, 'quiet');
  assert.equal(r.measure.shrinkW, 0);
});

test('resize tracker: touch is unable', () => {
  const t = new ResizeTracker(win());
  assert.equal(t.update(win({ touch: true, innerW: 400 })).status, 'unable');
});

test('shortcuts match the DevTools chords and ignore look-alikes', () => {
  assert.equal(matchShortcut({ key: 'F12' }), 'F12');
  assert.equal(matchShortcut({ key: 'I', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+I');
  assert.equal(matchShortcut({ key: 'j', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+J');
  assert.equal(matchShortcut({ key: 'i', metaKey: true, altKey: true }), '⌘⌥I');
  assert.equal(matchShortcut({ key: 'ˆ', code: 'KeyI', metaKey: true, altKey: true }), '⌘⌥I');
  assert.equal(matchShortcut({ key: 'i' }), '');
  assert.equal(matchShortcut({ key: 'i', ctrlKey: true }), '');
  assert.equal(matchShortcut({ key: 'F11' }), '');
  assert.equal(classifyShortcut('F12').status, 'fired');
  assert.equal(classifyShortcut('F12').weight, 0.25);
  assert.equal(classifyShortcut('').status, 'quiet');
  assert.equal(classifyShortcut('', { listening: false }).status, 'unable');
});

test('console getter: one read per call is quiet, a second read fires, automation is ambiguous', () => {
  assert.equal(classifyConsoleGetter({ calls: 0, reads: 0 }).status, 'unable');
  assert.equal(classifyConsoleGetter({ calls: 5, reads: 5 }).status, 'quiet');
  const open = classifyConsoleGetter({ calls: 5, reads: 10 });
  assert.equal(open.status, 'fired');
  assert.equal(open.weight, 0.7);
  const driven = classifyConsoleGetter({ calls: 5, reads: 10, automation: true });
  assert.equal(driven.status, 'ambiguous');
  assert.equal(driven.counts, false);
  assert.match(driven.reason, /not read as a person/);
});

test('opt-in probes say they are off, and they fire only past the threshold', () => {
  assert.equal(classifyConsoleTiming({ enabled: false }).status, 'off');
  assert.equal(classifyConsoleTiming({ enabled: true, ms: 0.2 }).status, 'quiet');
  assert.equal(classifyConsoleTiming({ enabled: true, ms: 3.5 }).status, 'fired');
  assert.equal(classifyDebuggerTiming({ enabled: false }).status, 'off');
  assert.match(classifyDebuggerTiming({ enabled: false }).reason, /pauses a worker/);
  assert.equal(classifyDebuggerTiming({ enabled: true, ms: 4 }).status, 'quiet');
  assert.equal(classifyDebuggerTiming({ enabled: true, ms: 400 }).weight, 0.85);
  assert.equal(classifyDebuggerTiming({ enabled: true, error: 'no worker' }).status, 'unable');
});

test('webdriver and known bindings are CDP evidence; a missing flag is unable', () => {
  assert.equal(classifyWebdriver(null).status, 'unable');
  assert.equal(classifyWebdriver(false).status, 'quiet');
  assert.equal(classifyWebdriver(true).status, 'fired');
  assert.equal(classifyBindings({ available: false }).status, 'unable');
  assert.equal(classifyBindings({ available: true, found: [] }).status, 'quiet');
  const found = classifyBindings({ available: true, found: ['__playwright__binding__'] });
  assert.equal(found.status, 'fired');
  assert.match(found.detail, /__playwright__binding__/);
});

test('binding scan sees fixed names and $cdc_ prefixes on own properties only', () => {
  const win = {};
  const doc = { $cdc_asdjflasutopfhvcZLmcfl_: 1, title: 'page' };
  assert.deepEqual(findBindings(win, doc), ['$cdc_asdjflasutopfhvcZLmcfl_']);
  win.__playwright__binding__ = true;
  assert.ok(findBindings(win, doc).includes('__playwright__binding__'));
});

test('prepareStack and the string-error probe are recorded and do not count', () => {
  const quiet = classifyPrepareStack({ hit: false });
  assert.equal(quiet.status, 'quiet');
  assert.equal(quiet.counts, false);
  const hit = classifyPrepareStack({ hit: true });
  assert.equal(hit.status, 'fired');
  assert.equal(hit.counts, false);
  assert.equal(classifyStringError({ enabled: false }).status, 'off');
  assert.equal(classifyStringError({ enabled: true, pending: true }).status, 'unable');
  assert.equal(classifyStringError({ enabled: true, sawEvent: true, filename: 'https://example/' }).status, 'quiet');
  const empty = classifyStringError({ enabled: true, sawEvent: true, filename: '' });
  assert.equal(empty.status, 'fired');
  assert.equal(empty.counts, false);
});

test('user agent parse distinguishes Edge from Chrome and names the OS', () => {
  assert.deepEqual(
    parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86'),
    { browser: 'edge', version: '131.0.2903.86', os: 'Windows' },
  );
  assert.equal(parseUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36').browser, 'chrome');
  assert.equal(parseUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0').browser, 'firefox');
  assert.equal(parseUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15').browser, 'safari');
  assert.equal(parseUserAgent('').browser, 'unknown');
});
