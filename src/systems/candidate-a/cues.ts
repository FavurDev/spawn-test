/**
 * Candidate A's local cue derivation.
 *
 * Candidate A's transition changes only `counters['count']` and `tick`, so the
 * derivation inspects only the counter diff. `CandidateACue` structurally
 * matches the presentation `CueModel` without importing it (import direction:
 * systems import no presentation).
 */

import type { WorldState } from '../../core/index.js';

/** Cue derived from one candidate A step; structurally matches `CueModel`. */
export interface CandidateACue {
  /** Cue category: `'counter-changed'` or `'no-change'`. */
  kind: string;
  /** Changed entity id, always `null` (candidate A changes no entity). */
  subject: string | null;
  /** Finite non-negative strength: changed counter count with a floor of 1, or 0. */
  intensity: number;
  /** Presentation text, always `null`. */
  label: string | null;
}

/**
 * Derive candidate A's cue from the pre-step and post-step state.
 *
 * A counter key present on only one side counts as changed (missing vs
 * present).
 *
 * @param prev State before the step; read only.
 * @param next State after the step; read only.
 * @returns A new `CandidateACue` naming the counter change.
 */
export function deriveCandidateACue(prev: WorldState, next: WorldState): CandidateACue {
  const keys = new Set<string>([...Object.keys(prev.counters), ...Object.keys(next.counters)]);
  let changedCount = 0;
  for (const key of keys) {
    if (prev.counters[key] !== next.counters[key]) {
      changedCount += 1;
    }
  }
  if (changedCount > 0) {
    return {
      kind: 'counter-changed',
      subject: null,
      intensity: Math.max(1, changedCount),
      label: null,
    };
  }
  return { kind: 'no-change', subject: null, intensity: 0, label: null };
}
