/**
 * Candidate B's `SystemModule`: the pure transition that performs the
 * attempt-lifecycle transition when the pipeline is invoked with a pending
 * action.
 *
 * The module is the transition owner: `stepCandidateB` attaches the pending
 * action to a `CandidateBContext` and routes the transition through the
 * pipeline, and this module delegates to the core `step`. Removing the module
 * from the pipeline therefore leaves the state unchanged on every tick.
 *
 * It reads no ambient time or randomness (ESLint BLOCK 4) and imports only
 * from the core barrel and the systems barrel.
 */

import { step } from '../../core/index.js';
import type { Action, DeterministicContext, WorldState } from '../../core/index.js';
import type { SystemModule } from '../index.js';
import { CANDIDATE_B_MODULE_ID, CANDIDATE_B_MODULE_ORDER } from './constants.js';

/**
 * Deterministic context extended with the action the candidate step function
 * wants the pipeline to apply on this tick. `pendingAction` is optional so a
 * plain `DeterministicContext` remains assignable to it.
 */
export interface CandidateBContext extends DeterministicContext {
  /** Action to apply this tick; absent when the pipeline runs without one. */
  pendingAction?: Action | null;
}

/** Narrow a context to one that carries a `pendingAction` property. */
function hasPendingAction(ctx: DeterministicContext): ctx is CandidateBContext {
  return 'pendingAction' in ctx;
}

/**
 * Candidate B's lifecycle module: applies the pending action through the core
 * `step` transition, or returns the state unchanged when no pending action is
 * present.
 */
export const CANDIDATE_B_MODULE: SystemModule = {
  id: CANDIDATE_B_MODULE_ID,
  order: CANDIDATE_B_MODULE_ORDER,
  apply: (state: WorldState, ctx: DeterministicContext): WorldState => {
    if (!hasPendingAction(ctx)) {
      return state;
    }
    const pending = ctx.pendingAction;
    if (pending === undefined) {
      return state;
    }
    return step(state, pending, ctx).state;
  },
};
