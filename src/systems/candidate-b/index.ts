/**
 * Public barrel for Candidate B's module set.
 *
 * Exports Candidate B's identifiers, module, step function, cue derivation,
 * pipeline factory and replay route. Nothing from `src/presentation` is
 * re-exported (ESLint BLOCK 6).
 */

export {
  CANDIDATE_B_ACTION_KINDS,
  CANDIDATE_B_CUE_KINDS,
  CANDIDATE_B_FIXTURE_ID,
  CANDIDATE_B_FIXTURE_PATH,
  CANDIDATE_B_MODULE_ID,
  CANDIDATE_B_MODULE_ORDER,
  CANDIDATE_B_START_SEED,
} from './constants.js';

export { CANDIDATE_B_MODULE } from './module.js';
export type { CandidateBContext } from './module.js';

export { candidateBRejection, stepCandidateB } from './step.js';

export { deriveCandidateBCue } from './cues.js';
export type { CandidateBCue } from './cues.js';

export { createCandidateBPipeline } from './pipeline.js';

export { replayCandidateB } from './replay.js';
