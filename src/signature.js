import { QUESTIONS } from './registry.js';
import { THRESHOLDS, REGISTRY_VERSION, VERSION } from './version.js';

const CHANNELS = ['devtools', 'cdp', 'movement'];
const CHANNEL_LABEL = { devtools: 'DevTools', cdp: 'CDP', movement: 'Movement' };

function round(n) {
  return +n.toFixed(3);
}

function noisyOr(weights) {
  const score = 1 - weights.reduce((p, w) => p * (1 - w), 1);
  return round(score);
}

function channelConfidence(state, score) {
  if (state === 'possible') return 'low';
  if (state !== 'detected') return null;
  if (score >= 0.7) return 'high';
  if (score >= 0.5) return 'medium';
  return 'low';
}

/**
 * One channel.
 * detected  — counting probes fired and the score cleared the threshold
 * possible  — something fired, and it is not enough
 * quiet     — at least one probe ran and nothing fired
 * unable    — no probe on this channel could run
 * ambiguous — the only evidence is confounded (for example a console read under webdriver)
 */
function judgeChannel(id, probes) {
  const mine = probes.filter((p) => p.channel === id && p.status !== 'dead');
  const fired = mine.filter((p) => p.status === 'fired' && p.counts !== false);
  const score = noisyOr(fired.map((p) => p.weight || 0));
  const ran = mine.filter((p) => p.status === 'fired' || p.status === 'quiet' || p.status === 'ambiguous');
  const ambiguous = mine.filter((p) => p.status === 'ambiguous');
  let state;
  if (score >= THRESHOLDS[id]) state = 'detected';
  else if (ambiguous.length && fired.length === 0) state = 'ambiguous';
  else if (fired.length) state = 'possible';
  else if (ran.length === 0) state = 'unable';
  else state = 'quiet';

  const considered = mine.filter((p) => p.status !== 'dead');
  const judged = considered.filter((p) => p.status === 'fired' || p.status === 'quiet' || p.status === 'ambiguous');
  let coverage = 'none';
  if (judged.length && judged.length === considered.length) coverage = 'full';
  else if (judged.length) coverage = 'partial';

  const gaps = mine
    .filter((p) => p.status === 'unable' || p.status === 'off' || p.status === 'ambiguous')
    .map((p) => ({ id: p.id, status: p.status, reason: p.reason || p.detail }));

  let summary = joinSummary(summarize(state, mine, fired), state, ambiguous);
  if (state !== 'unable') {
    const missed = mine.filter((p) => p.status === 'unable').map((p) => p.reason).filter(Boolean);
    if (missed.length) summary = `${summary} Not judged: ${missed.join(' ')}`.trim();
  }

  return {
    question: QUESTIONS[id],
    state,
    coverage,
    score,
    confidence: channelConfidence(state, score),
    summary,
    evidence: fired.filter(() => state === 'detected' || state === 'possible').map((p) => p.id),
    gaps,
  };
}

function joinSummary(summary, state, ambiguous) {
  if ((state === 'possible' || state === 'detected') && ambiguous.length) {
    const extra = ambiguous.map((p) => p.reason).filter(Boolean).join(' ');
    if (extra && !summary.includes(extra)) return `${summary} ${extra}`.trim();
  }
  return summary;
}

function summarize(state, mine, fired) {
  if (state === 'unable') {
    return mine.find((p) => p.status === 'unable')?.reason || 'No probe on this channel could run.';
  }
  if (state === 'ambiguous') {
    return mine.find((p) => p.status === 'ambiguous')?.reason || 'The evidence is confounded.';
  }
  if (state === 'detected' || state === 'possible') {
    const bits = fired.map((p) => p.detail).filter(Boolean);
    if (state === 'possible') bits.push('That is not enough to call this detected.');
    return bits.join(' ');
  }
  return '';
}

function movementSignature(probes, state) {
  if (state === 'unable') return null;
  const delta = probes.find((p) => p.id === 'window-delta');
  const jump = probes.find((p) => p.id === 'resize-jump');
  const pattern = [delta, jump].map((p) => p?.measure?.pattern).find((p) => p && p !== 'none') || 'none';
  return {
    pattern,
    growthPx: delta?.measure?.growth ?? null,
    axis: delta?.measure?.axis ?? null,
    gapW: delta?.measure?.dw ?? null,
    gapH: delta?.measure?.dh ?? null,
    shrinkW: jump?.measure?.shrinkW ?? null,
    shrinkH: jump?.measure?.shrinkH ?? null,
    zoomSinceLoad: delta?.measure?.zoomSinceLoad ?? null,
  };
}

export function headlineOf(outcome, { notRun = [], recorded = [] } = {}) {
  const lines = CHANNELS.map((id) => {
    const o = outcome[id];
    let line = `${CHANNEL_LABEL[id]}: ${o.state} (coverage ${o.coverage})`;
    if (o.summary) line += `. ${o.summary}`;
    if (!line.endsWith('.')) line += '.';
    return line;
  });
  if (notRun.length) lines.push(`Not run: ${notRun.map((p) => `${p.id} (${p.reason})`).join('; ')}.`);
  if (recorded.length) lines.push(`Recorded, not counted: ${recorded.map((p) => `${p.id} — ${p.detail}`).join(' ')}`);
  return lines.join(' ');
}

/**
 * Build the signature object. There is no `opened` or `isOpen` field.
 * @param {object} input
 * @param {object[]} input.probes
 * @param {object} input.env
 * @param {string} [input.collectedAt]
 * @param {number} [input.elapsedMs]
 * @param {object} [input.meta]
 */
export function buildSignature({ probes, env, collectedAt, elapsedMs = 0, meta = {} }) {
  const outcome = {};
  for (const id of CHANNELS) outcome[id] = judgeChannel(id, probes);
  outcome.movement.signature = movementSignature(probes, outcome.movement.state);

  const notRun = probes.filter((p) => p.status === 'off').map((p) => ({ id: p.id, reason: p.reason || 'off' }));
  const recorded = probes.filter((p) => p.counts === false && p.status === 'fired' && p.support === 'unconfirmed');
  const headline = headlineOf(outcome, { notRun, recorded });

  return {
    kind: 'devTools-snitch',
    version: VERSION,
    registry: REGISTRY_VERSION,
    collectedAt: collectedAt || new Date().toISOString(),
    elapsedMs: Math.round(elapsedMs),
    headline,
    outcome,
    probes,
    retired: probes.filter((p) => p.status === 'dead').map((p) => ({ id: p.id, channel: p.channel, reason: p.reason, detail: p.detail })),
    env,
    meta,
  };
}
