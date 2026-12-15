/**
 * Candidate A's step function: validate the action against candidate A's
 * action set, carry it on the context, apply the pipeline and build the step
 * outcome.
 */

import { normalize } from '../../core/index.js';
import type {
  Action,
  DeterministicContext,
  StepOutcome,
  StepResult,
  WorldState,
} from '../../core/index.js';
import type { Pipeline } from '../index.js';
import { CANDIDATE_A_ACTION_KINDS } from './constants.js';
import { withCandidateAAction } from './context.js';

/**
 * Apply one action to a state through candidate A's pipeline.
 *
 * An action kind outside candidate A's action set is rejected as
 * `'unknown-action'` and a non-finite `increment` value as `'invalid-value'`;
 * both return the identical `state` reference without invoking the pipeline.
 * Otherwise the action is carried on the context and the pipeline applies the
 * transition.
 *
 * @param state Current state; never mutated.
 * @param action Action to apply, or `null` for no input this tick.
 * @param ctx Deterministic context; never mutated.
 * @param pipeline Candidate A's pipeline (or an empty pipeline for removal checks).
 * @returns The next state and its step outcome.
 */
export function stepCandidateA(
  state: WorldState,
  action: Action | null,
  ctx: DeterministicContext,
  pipeline: Pipeline,
): StepResult {
  if (action !== null) {
    if (!(CANDIDATE_A_ACTION_KINDS as readonly string[]).includes(action.kind)) {
      const rejectedOutcome: StepOutcome = { ...normalize(state), rejected: 'unknown-action' };
      return { state, outcome: rejectedOutcome };
    }
    if (action.kind === 'increment' && action.value !== null && !Number.isFinite(action.value)) {
      const rejectedOutcome: StepOutcome = { ...normalize(state), rejected: 'invalid-value' };
      return { state, outcome: rejectedOutcome };
    }
  }

  const candidateCtx = withCandidateAAction(ctx, action);
  const nextState = pipeline.applySystems(state, candidateCtx);
  const outcome: StepOutcome = { ...normalize(nextState), rejected: null };
  return { state: nextState, outcome };
}
