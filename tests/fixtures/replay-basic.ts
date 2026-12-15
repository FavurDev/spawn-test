/**
 * Typed replay fixture for the Sprint 1 replay suite (Task 4).
 *
 * The fixture is a TypeScript module rather than JSON so the `ReplayFixture`
 * contract is checked statically under `strict` / `strictTypeChecked` without
 * a `JSON.parse` assertion. Tests must clone it before any mutation-prone use;
 * the shared constant is never mutated in place.
 *
 * `entityDigest: '811c9dc5'` is the digest of an empty entity map: the Sprint 1
 * core creates no entities, so every fixture carries the hash of the empty
 * string (`fnv1a32('')` -> 2166136261 -> hex `811c9dc5`).
 */

import { REPLAY_SCHEMA_VERSION } from '../../src/core/index.js';
import type { ReplayFixture } from '../../src/core/index.js';

/** Neutral increment/noop fixture: seed 7, three ticks, final counter count 3. */
export const REPLAY_BASIC_FIXTURE: ReplayFixture = {
  id: 'replay-basic-001',
  schemaVersion: REPLAY_SCHEMA_VERSION,
  seed: 7,
  start: { seed: 7 },
  trace: [
    { tick: 0, action: { kind: 'increment', target: null, value: 2 } },
    { tick: 1, action: { kind: 'increment', target: null, value: 1 } },
    { tick: 2, action: { kind: 'noop', target: null, value: null } },
  ],
  expected: {
    phase: 'active',
    tick: 3,
    counters: { count: 3 },
    flags: {},
    entityDigest: '811c9dc5',
  },
  notes:
    'Neutral increment/noop trace: the same seed and trace reproduce one normalized outcome; changing the input at tick 1 diverges at tick 1.',
};
