/**
 * Candidate B's cue derivation: maps the pre-step state and the step outcome
 * to Candidate B's cue vocabulary without importing the presentation layer
 * (ESLint BLOCK 6 forbids `src/systems/**` from importing `src/presentation`).
 *
 * The returned shape is structurally identical to the shared `CueModel`, so
 * tests can cross-check it against `describeOutcome` for every tick of the
 * trace.
 */

import type { EntityId, LogicalOutcome, WorldState } from '../../core/index.js';

/** Candidate B's cue shape; structurally identical to the shared `CueModel`. */
export interface CandidateBCue {
  /** Structural change category: `'phase-changed'` or `'no-change'`. */
  kind: string;

  /** Always `null`: Candidate B changes no entity. */
  subject: EntityId | null;

  /** Finite non-negative strength: `1` when the phase changed, else `0`. */
  intensity: number;

  /** Always `null`: presentation text stays unset (ADR-010). */
  label: string | null;
}

/**
 * Derive Candidate B's cue from the pre-step state and the step outcome.
 *
 * @param prev State before the step; read only.
 * @param outcome The step's normalized outcome; read only.
 * @returns `'phase-changed'` with intensity `1` when the phase changed,
 *   otherwise `'no-change'` with intensity `0`; subject and label are `null`.
 */
export function deriveCandidateBCue(prev: WorldState, outcome: LogicalOutcome): CandidateBCue {
  if (outcome.phase !== prev.phase) {
    return { kind: 'phase-changed', subject: null, intensity: 1, label: null };
  }
  return { kind: 'no-change', subject: null, intensity: 0, label: null };
}
