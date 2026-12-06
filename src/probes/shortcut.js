import { row } from './shape.js';

/** F12, Ctrl+Shift+I/J/C/K/E/M, ⌘⌥I/J/C/K. Returns the chord, or ''. */
export function matchShortcut(e) {
  if (!e) return '';
  const k = String(e.key || '').toLowerCase();
  if (e.key === 'F12') return 'F12';
  if (e.ctrlKey && e.shiftKey && !e.altKey && ['i', 'j', 'c', 'k', 'e', 'm'].includes(k)) return `Ctrl+Shift+${k.toUpperCase()}`;
  if (e.metaKey && e.altKey && !e.ctrlKey && ['i', 'j', 'c', 'k'].includes(k)) return `⌘⌥${k.toUpperCase()}`;
  if (e.metaKey && e.altKey && !e.ctrlKey && ['KeyI', 'KeyJ', 'KeyC', 'KeyK'].includes(e.code)) return `⌘⌥${e.code.slice(3)}`;
  return '';
}

export function classifyShortcut(last, { listening = true } = {}) {
  const base = { id: 'shortcut', channel: 'devtools', label: 'DevTools keyboard shortcut', support: 'chrome-156' };
  if (!listening) {
    return row({
      ...base, status: 'unable', counts: false, measure: { last: null },
      reason: 'Shortcut listening has not started, so a DevTools key could not be judged.',
      detail: 'Shortcut listening has not started.',
    });
  }
  if (!last) {
    return row({ ...base, status: 'quiet', weight: 0, measure: { last: null }, detail: 'No DevTools shortcut was pressed in this tab.' });
  }
  return row({
    ...base, status: 'fired', weight: 0.25, confidence: 'low', measure: { last },
    detail: `${last} was pressed. The page cannot see whether DevTools opened. Inspect and the browser menu never produce a key event.`,
  });
}
