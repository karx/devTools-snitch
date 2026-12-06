export const VERSION = '0.1.0';

/** Bump when a probe is added, retired, reweighted, or confirmed by a lab row. */
export const REGISTRY_VERSION = '2026.12.0';

/**
 * Score at which a channel is "detected" rather than only "possible".
 * This is not a boolean API. Callers that want the old easter-egg gate
 * (kaaroTaken's Cheater overlay) can compare `outcome.*.score` with these.
 */
export const THRESHOLDS = {
  devtools: 0.55,
  cdp: 0.55,
  movement: 0.5,
};
