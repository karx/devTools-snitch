import { confidenceOf, row } from './shape.js';

export const DELTA_ABS = 160;
export const DELTA_GROWTH = 120;
export const JUMP_MIN = 150;

const pick = (s) => ({ outerW: s.outerW, outerH: s.outerH, innerW: s.innerW, innerH: s.innerH, dpr: s.dpr });

/**
 * Outer-minus-inner gap against a baseline taken at load.
 * `s.touch` or a very small window becomes `unable`: those surfaces have no
 * browser chrome to compare, so a number there would be a guess.
 */
export function windowDelta(s) {
  const base = { id: 'window-delta', channel: 'movement', label: 'Window size delta', support: 'chrome-156' };
  if (!s || s.error) {
    return row({ ...base, status: 'unable', counts: false, reason: s?.error || 'No window measurement.', detail: 'The window size could not be read.' });
  }
  if (s.touch || s.innerW < 500) {
    return row({
      ...base, status: 'unable', counts: false, measure: pick(s),
      reason: 'Touch device or very small window: the browser reports no chrome to compare, so a docked panel cannot be judged from size.',
      detail: 'Movement from window size is unable on this surface.',
    });
  }
  if (!s.baseline) {
    return row({ ...base, status: 'unable', counts: false, measure: pick(s), reason: 'No size baseline was taken at load.', detail: 'Movement from window size is unable without a baseline.' });
  }
  const zoom = s.baseline.dpr ? s.dpr / s.baseline.dpr : 1;
  const zoomed = Math.abs(zoom - 1) > 0.02;
  const innerW = s.innerW * zoom;
  const innerH = s.innerH * zoom;
  const dw = Math.round(s.outerW - innerW);
  const dh = Math.round(s.outerH - innerH);
  const grewW = dw - s.baseline.dw;
  const grewH = dh - s.baseline.dh;
  const growth = Math.max(grewW, grewH);
  const size = Math.max(dw, dh);
  const axis = grewW >= grewH ? 'width' : 'height';
  const measure = { ...pick(s), dw, dh, baseDw: s.baseline.dw, baseDh: s.baseline.dh, growth: Math.round(growth), axis, zoomSinceLoad: +zoom.toFixed(2), pattern: 'none' };
  let weight = 0;
  let detail = '';
  let pattern = 'none';
  if (growth >= DELTA_GROWTH) {
    weight = 0.6;
    pattern = 'gap-grew';
    detail = `The gap grew ${Math.round(growth)} px since load (${axis}).`;
  } else if (dw >= DELTA_ABS || dh >= DELTA_ABS + 130) {
    weight = 0.4;
    pattern = 'gap-already-large';
    detail = `The gap is ${size} px (${axis}). A gap that large at load is a weak sign: the panel may already have been open, and this page did not see it open.`;
  }
  if (weight && zoomed) {
    weight = 0.2;
    detail += ' Browser zoom changed since load, so this is approximate.';
  }
  measure.pattern = pattern;
  if (!weight) return row({ ...base, status: 'quiet', measure, detail: 'The outer-minus-inner gap did not grow, and it is not large.' });
  return row({ ...base, status: 'fired', weight, confidence: confidenceOf(weight), measure, detail });
}

/** Tracks "the viewport shrank but the window didn't". */
export class ResizeTracker {
  constructor(s) { this.prev = s; this.netW = 0; this.netH = 0; this.blocked = null; this.seen = false; }
  update(s) {
    if (!s || s.error || s.touch || s.innerW < 500) {
      this.blocked = !s || s.error
        ? (s?.error || 'No window measurement.')
        : 'Touch device or very small window: the browser reports no chrome to compare, so a docked panel cannot be judged from size.';
      this.prev = s;
      this.seen = true;
      return this.result();
    }
    this.blocked = null;
    const sameOuter = Math.abs(s.outerW - this.prev.outerW) <= 2 && Math.abs(s.outerH - this.prev.outerH) <= 2;
    const sameZoom = Math.abs(s.dpr - this.prev.dpr) < 0.01;
    if (sameOuter && sameZoom) {
      this.netW += this.prev.innerW - s.innerW;
      this.netH += this.prev.innerH - s.innerH;
    } else if (!sameOuter) {
      this.netW = 0;
      this.netH = 0;
    }
    this.prev = s;
    this.seen = true;
    return this.result();
  }
  result() {
    const base = { id: 'resize-jump', channel: 'movement', label: 'Viewport shrank, window did not', support: 'chrome-156' };
    if (this.blocked) {
      return row({ ...base, status: 'unable', counts: false, reason: this.blocked, detail: 'The resize pattern could not be judged.', measure: { shrinkW: 0, shrinkH: 0, pattern: 'none' } });
    }
    const w = Math.max(this.netW, 0);
    const h = Math.max(this.netH, 0);
    const size = Math.max(w, h);
    const measure = { shrinkW: Math.round(this.netW), shrinkH: Math.round(this.netH), pattern: 'none' };
    if (size < JUMP_MIN) return row({ ...base, status: 'quiet', measure, detail: 'The viewport did not shrink while the window held still.' });
    measure.pattern = 'viewport-shrank';
    return row({
      ...base, status: 'fired', weight: 0.5, confidence: 'medium', measure,
      detail: `The page area lost ${Math.round(size)} px (${w >= h ? 'width' : 'height'}) while the browser window kept its size.`,
    });
  }
}
