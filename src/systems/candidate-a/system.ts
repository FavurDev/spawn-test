/**
 * Candidate A's single `SystemModule`: reads the carried action, guards it
 * against candidate A's action set and delegates the transition to the core
 * `step`.
 */

import { step } from '../../core/index.js';
import type { DeterministicContext, WorldState } from '../../core/index.js';
import type { SystemModule } from '../index.js';
import {
  CANDIDATE_A_ACTION_KINDS,
  CANDIDATE_A_SYSTEM_ID,
  CANDIDATE_A_SYSTEM_ORDER,
} from './constants.js';
import { isCandidateAContext } from './context.js';

/**
 * Candidate A's pure transition.
 *
 * A plain context without a carried action, or a carried action outside
 * candidate A's action set, returns the identical `state` reference. Otherwise
 * the transition is delegated to the core `step` so increment, default-value
 * and clamp semantics are not duplicated.
 */
export const candidateASystem: SystemModule = {
  id: CANDIDATE_A_SYSTEM_ID,
  order: CANDIDATE_A_SYSTEM_ORDER,
  apply: (state: WorldState, ctx: DeterministicContext): WorldState => {
    if (!isCandidateAContext(ctx)) {
      return state;
    }
    const action = ctx.action;
    if (
      action !== null &&
      !(CANDIDATE_A_ACTION_KINDS as readonly string[]).includes(action.kind)
    ) {
      return state;
    }
    return step(state, action, ctx).state;
  },
};
