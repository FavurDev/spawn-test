/**
 * Candidate B identifiers and vocabularies.
 *
 * Single source of Candidate B's action set, cue vocabulary, module identity,
 * starting seed and fixture path so the module, step, cue derivation, replay
 * route and tests never repeat literals. No imports, no logic, no mutable
 * state, and no genre, setting, camera, rule list or title.
 */

/** Candidate B's ordered action set: the only action kinds it accepts. */
export const CANDIDATE_B_ACTION_KINDS: readonly string[] = ['resolve', 'reset', 'noop'];

/** Candidate B's ordered cue vocabulary. */
export const CANDIDATE_B_CUE_KINDS: readonly string[] = ['phase-changed', 'no-change'];

/** Stable id of Candidate B's recorded replay fixture. */
export const CANDIDATE_B_FIXTURE_ID = 'candidate-b-001';

/** Stable id of Candidate B's lifecycle system module. */
export const CANDIDATE_B_MODULE_ID = 'candidate-b-lifecycle';

/** Explicit update order of Candidate B's module; unique within its pipeline. */
export const CANDIDATE_B_MODULE_ORDER = 100;

/** Shared starting seed of Candidate B's recorded trace. */
export const CANDIDATE_B_START_SEED = 7;

/** Repository-relative path of Candidate B's recorded replay fixture. */
export const CANDIDATE_B_FIXTURE_PATH = 'discovery/replays/candidate-b-001.json';
