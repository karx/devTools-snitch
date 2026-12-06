/** A probe row on the signature. `counts: false` is recorded and does not move a score. */
export function row(fields) {
  return {
    weight: 0,
    confidence: null,
    measure: {},
    detail: '',
    reason: null,
    counts: true,
    support: 'measured',
    ...fields,
  };
}

export function confidenceOf(weight) {
  if (weight >= 0.7) return 'high';
  if (weight >= 0.4) return 'medium';
  return 'low';
}
