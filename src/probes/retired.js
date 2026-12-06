import { REGISTRY } from '../registry.js';
import { row } from './shape.js';

/** Dead techniques, present on every signature, never executed. */
export function retiredProbes() {
  return REGISTRY.filter((entry) => entry.support === 'dead').map((entry) => row({
    id: entry.id,
    channel: entry.channel,
    label: entry.label,
    status: 'dead',
    counts: false,
    support: 'dead',
    measure: { retired: entry.retired },
    detail: entry.detail,
    reason: entry.retired,
  }));
}
