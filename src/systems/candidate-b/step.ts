/**
 * Candidate B's action-set gate, rejection derivation and pipeline-routed
 * transition.
 *
 * `stepCandidateB` is the function tests and the replay route call instead of
 * the core `step`. It rejects any action kind outside Candidate B's action set
 * before the pipeline runs, then routes in-set actions (and a `null` action)
 * through the candidate pipeline so the module owns the transition.
 */

import { normalize } from '../../core/index.js';
import type {
  Action,
  DeterministicContext,
  RejectedReason,
  StepOutcome,
  StepResult,
  WorldState,
} from '../../core/index.js';
import type { Pipeline } from '../index.js';
import { CANDIDATE_B_ACTION_KINDS } from './constants.js';
import type { CandidateBContext } from './module.js';

/**
 * Derive the rejection reason for an in-set action against the current state.
 *
 * Mirrors the core `step` semantics: a `null` action is never rejected; any
 * non-reset action on a resolved attempt is `'attempt-resolved'`; a reset on an
 * active attempt is `'reset-while-active'`; otherwise `null`.
 *
 * @param state Current state; read only.
 * @param action Action to classify, or `null` for no input this tick.
 * @returns The rejection reason, or `null` when the action is allowed.
 */
export function candidateBRejection(state: WorldState, action: Action | null): RejectedReason | null {
  if (action === null) {
    return null;
  }
  if (state.phase === 'resolved' && action.kind !== 'reset') {
    return 'attempt-resolved';
  }
  if (action.kind === 'reset' && state.phase !== 'resolved') {
    return 'reset-while-active';
  }
  return null;
}

/**
 * Apply one action to a state through Candidate B's pipeline.
 *
 * An action kind outside Candidate B's action set is rejected as
 * `'unknown-action'` and returns the identical state reference without
 * invoking the pipeline. Otherwise the action is attached to the context as
 * `pendingAction` and the pipeline applies the transition; the outcome is the
 * normalized next state plus the derived rejection reason.
 *
 * @param state Current state; never mutated.
 * @param action Action to apply, or `null` for no input this tick.
 * @param ctx Deterministic context; never mutated.
 * @param pipeline Candidate B's pipeline (or an empty pipeline for removal checks).
 * @returns The next state and its step outcome.
 */
export function stepCandidateB(
  state: WorldState,
  action: Action | null,
  ctx: DeterministicContext,
  pipeline: Pipeline,
): StepResult {
  if (action !== null && !CANDIDATE_B_ACTION_KINDS.includes(action.kind)) {
    const rejectedOutcome: StepOutcome = { ...normalize(state), rejected: 'unknown-action' };
    return { state, outcome: rejectedOutcome };
  }

  const reason = candidateBRejection(state, action);
  const actionCtx: CandidateBContext = { ...ctx, pendingAction: action };
  const nextState = pipeline.applySystems(state, actionCtx);
  const outcome: StepOutcome = { ...normalize(nextState), rejected: reason };
  return { state: nextState, outcome };
}
