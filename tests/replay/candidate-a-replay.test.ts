/**
 * Candidate A replay suite (Sprint 2, Task 3): the recorded trace replays to
 * its predicted normalized outcome, the starting condition is the brief's
 * shared starting condition, the per-tick cue sequence equals the predicted
 * visible outcome, and the fixture artifact is well formed.
 *
 * All tests are pure and synchronous: no timers, randomness, network, mocks or
 * GUI. The fixture is read from disk through `loadCandidateAFixture()`, which
 * returns a fresh object per call.
 */

import { describe, expect, it } from 'vitest';

import {
  MAX_INPUTS_PER_TICK,
  REPLAY_SCHEMA_VERSION,
  compareOutcomes,
  createInitialState,
  normalize,
  type LogicalOutcome,
  type WorldState,
} from '../../src/core/index.js';
import {
  CANDIDATE_A_ACTION_KINDS,
  CANDIDATE_A_FIXTURE_ID,
  CANDIDATE_A_START_SEED,
  runCandidateAReplay,
  type CandidateACue,
} from '../../src/systems/candidate-a/index.js';
import { loadCandidateAFixture } from '../fixtures/candidate-a.js';

/** The predicted normalized outcome of the recorded Candidate A trace. */
const PREDICTED_OUTCOME: LogicalOutcome = {
  phase: 'active',
  tick: 4,
  counters: { count: 4 },
  flags: {},
  entityDigest: '811c9dc5',
};

/** The brief's shared starting condition, normalized. */
const SHARED_START_OUTCOME: LogicalOutcome = {
  phase: 'active',
  tick: 0,
  counters: {},
  flags: {},
  entityDigest: '811c9dc5',
};

/** The brief's shared starting condition, as a full state. */
const SHARED_START_STATE: WorldState = {
  schemaVersion: 1,
  seed: 7,
  tick: 0,
  phase: 'active',
  entities: {},
  counters: {},
  flags: {},
};

/** The predicted per-tick cue sequence of the recorded trace. */
const PREDICTED_CUES: readonly CandidateACue[] = [
  { kind: 'counter-changed', subject: null, intensity: 1, label: null },
  { kind: 'counter-changed', subject: null, intensity: 1, label: null },
  { kind: 'no-change', subject: null, intensity: 0, label: null },
  { kind: 'counter-changed', subject: null, intensity: 1, label: null },
];

describe('candidate A replay: predicted outcome (R-1..R-2)', () => {
  it('R-1: the recorded trace replays to the predicted normalized outcome', () => {
    // Arrange
    const fixture = loadCandidateAFixture();

    // Act
    const result = runCandidateAReplay(fixture);

    // Assert
    expect(result.fixtureId).toBe('candidate-a-001');
    expect(result.fixtureId).toBe(CANDIDATE_A_FIXTURE_ID);
    expect(result.divergedAtTick).toBeNull();
    expect(compareOutcomes(fixture.expected, result.outcome).equal).toBe(true);
    expect(result.outcome).toEqual(PREDICTED_OUTCOME);
  });

  it('R-2: replaying twice produces identical outcomes', () => {
    // Arrange
    const fixture = loadCandidateAFixture();

    // Act
    const first = runCandidateAReplay(fixture);
    const second = runCandidateAReplay(fixture);

    // Assert
    expect(compareOutcomes(first.outcome, second.outcome).equal).toBe(true);
    expect(first.outcome).toEqual(second.outcome);
    expect(first.divergedAtTick).toBeNull();
    expect(second.divergedAtTick).toBeNull();
  });
});

describe('candidate A replay: starting condition (R-3)', () => {
  it("R-3: candidate A starts from the brief's shared starting condition", () => {
    // Arrange
    const fixture = loadCandidateAFixture();

    // Act
    const initial = createInitialState(fixture.seed);
    const initialOutcome = normalize(initial);

    // Assert
    expect(fixture.seed).toBe(7);
    expect(fixture.start.seed).toBe(7);
    expect(CANDIDATE_A_START_SEED).toBe(7);
    expect(initial).toEqual(SHARED_START_STATE);
    expect(initialOutcome).toEqual(SHARED_START_OUTCOME);
  });
});

describe('candidate A replay: predicted visible outcome (R-4)', () => {
  it('R-4: the per-tick cue sequence equals the predicted visible outcome', () => {
    // Arrange
    const fixture = loadCandidateAFixture();

    // Act
    const result = runCandidateAReplay(fixture);

    // Assert
    expect(result.cues).toEqual(PREDICTED_CUES);
    expect(result.cues).toHaveLength(4);
    for (const cue of result.cues) {
      expect(cue.subject).toBeNull();
      expect(cue.label).toBeNull();
    }
  });
});

describe('candidate A replay: fixture shape (R-5..R-7)', () => {
  it('R-5: the fixture holds an ordered InputTrace with at most one event per tick', () => {
    // Arrange
    const fixture = loadCandidateAFixture();

    // Act
    const ticks = fixture.trace.map((event) => event.tick);
    const kinds = fixture.trace.map((event) => event.action.kind);

    // Assert
    expect(Array.isArray(fixture.trace)).toBe(true);
    expect(fixture.trace.length).toBeLessThanOrEqual(4);
    expect(MAX_INPUTS_PER_TICK).toBe(1);
    for (const tick of ticks) {
      expect(Number.isSafeInteger(tick)).toBe(true);
      expect(tick).toBeGreaterThanOrEqual(0);
    }
    for (let index = 1; index < ticks.length; index += 1) {
      const previous = ticks[index - 1];
      const current = ticks[index];
      expect(previous).toBeDefined();
      expect(current).toBeDefined();
      if (previous !== undefined && current !== undefined) {
        expect(current).toBeGreaterThan(previous);
      }
    }
    expect(new Set(ticks).size).toBe(ticks.length);
    for (const kind of kinds) {
      expect(CANDIDATE_A_ACTION_KINDS).toContain(kind);
    }
  });

  it('R-6: the fixture notes state the predicted visible outcome', () => {
    // Arrange
    const fixture = loadCandidateAFixture();

    // Act
    const notes = fixture.notes;

    // Assert
    expect(typeof notes).toBe('string');
    expect(notes).toContain('counter-changed');
    expect(notes).toContain('no-change');
    expect(notes).toContain('intensity');
  });

  it('R-7: the fixture carries the required ReplayFixture fields', () => {
    // Arrange
    const fixture = loadCandidateAFixture();

    // Act
    const keys = Object.keys(fixture).sort();
    const expectedKeys = Object.keys(fixture.expected).sort();

    // Assert
    expect(keys).toEqual(['expected', 'id', 'notes', 'schemaVersion', 'seed', 'start', 'trace']);
    expect(fixture.schemaVersion).toBe(REPLAY_SCHEMA_VERSION);
    expect(expectedKeys).toEqual(['counters', 'entityDigest', 'flags', 'phase', 'tick']);
  });
});
