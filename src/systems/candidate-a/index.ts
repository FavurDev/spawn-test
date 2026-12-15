/**
 * Public barrel for candidate A's module set.
 *
 * Exports candidate A's identifiers, context helpers, module, pipeline factory,
 * step function, cue derivation and replay route. Nothing from
 * `src/presentation` is re-exported.
 */

export {
  CANDIDATE_A_ACTION_KINDS,
  CANDIDATE_A_COUNT_KEY,
  CANDIDATE_A_CUE_KINDS,
  CANDIDATE_A_FIXTURE_ID,
  CANDIDATE_A_START_SEED,
  CANDIDATE_A_SYSTEM_ID,
  CANDIDATE_A_SYSTEM_ORDER,
} from './constants.js';

export { isCandidateAContext, withCandidateAAction } from './context.js';
export type { CandidateAContext } from './context.js';

export { candidateASystem } from './system.js';
export { createCandidateAPipeline } from './pipeline.js';
export { stepCandidateA } from './step.js';
export { deriveCandidateACue } from './cues.js';
export type { CandidateACue } from './cues.js';
export { runCandidateAReplay } from './replay.js';
export type { CandidateAReplayResult } from './replay.js';
