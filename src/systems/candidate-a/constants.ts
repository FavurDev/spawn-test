/**
 * Candidate A's fixed vocabulary: action set, cue kinds, module identity,
 * order, fixture id, count key and start seed.
 *
 * This module has no imports, no logic and no mutable state; every value is
 * copied from the candidate brief's Decision Values table.
 */

/** Candidate A's action set: counter accumulation through `increment` and `noop`. */
export const CANDIDATE_A_ACTION_KINDS = ['increment', 'noop'] as const;

/** Candidate A's cue vocabulary. */
export const CANDIDATE_A_CUE_KINDS = ['counter-changed', 'no-change'] as const;

/** Stable `SystemModule.id` for candidate A's single module. */
export const CANDIDATE_A_SYSTEM_ID = 'candidate-a';

/** Unique `SystemModule.order` for candidate A's module. */
export const CANDIDATE_A_SYSTEM_ORDER = 100;

/** `ReplayFixture.id` of candidate A's recorded fixture. */
export const CANDIDATE_A_FIXTURE_ID = 'candidate-a-001';

/** The single counter key candidate A writes. */
export const CANDIDATE_A_COUNT_KEY = 'count';

/** Shared starting seed from the candidate brief. */
export const CANDIDATE_A_START_SEED = 7;
