/**
 * Candidate B replay suite (Sprint 2, Task 4): the recorded trace replays to
 * its predicted normalized outcome, the starting condition is the brief's
 * shared starting condition, and the fixture artifact is well formed.
 *
 * All tests are pure and synchronous: no timers, randomness, network, mocks or
 * GUI. The fixture is read from disk through `readCandidateBFixture()`, which
 * returns a fresh object per call.
 */

import { describe, expect, it } from 'vitest';

import {
  REPLAY_SCHEMA_VERSION,
  compareOutcomes,
  createInitialState,
  normalize,
  type LogicalOutcome,
} from '../../src/core/index.js';
import {
  CANDIDATE_B_ACTION_KINDS,
  CANDIDATE_B_FIXTURE_ID,
  CANDIDATE_B_START_SEED,
  createCandidateBPipeline,
  replayCandidateB,
} from '../../src/systems/candidate-b/index.js';
import { readCandidateBFixture } from '../fixtures/candidate-b.js';

/** The predicted normalized outcome of the recorded Candidate B trace. */
const PREDICTED_OUTCOME: LogicalOutcome = {
  phase: 'active',
  tick: 1,
  counters: {},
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

describe('candidate-b replay: predicted outcome (R-1)', () => {
  it("R-1: candidate B's recorded trace replays to its predicted normalized outcome", () => {
    // Arrange
    const fixture = readCandidateBFixture();
    const pipeline = createCandidateBPipeline();

    // Act
    const result = replayCandidateB(fixture, pipeline);

    // Assert
    expect(result.fixtureId).toBe('candidate-b-001');
    expect(result.fixtureId).toBe(CANDIDATE_B_FIXTURE_ID);
    expect(compareOutcomes(fixture.expected, result.outcome).equal).toBe(true);
    expect(result.divergedAtTick).toBeNull();
    expect(result.outcome).toEqual(PREDICTED_OUTCOME);
  });
});

describe('candidate-b replay: shared starting condition (R-2)', () => {
  it("R-2: candidate B starts from the brief's shared starting condition", () => {
    // Arrange
    const fixture = readCandidateBFixture();

    // Act
    const initial = normalize(createInitialState(fixture.seed));

    // Assert
    expect(fixture.seed).toBe(7);
    expect(fixture.start.seed).toBe(7);
    expect(CANDIDATE_B_START_SEED).toBe(7);
    expect(initial).toEqual(SHARED_START_OUTCOME);
  });
});

describe('candidate-b replay: fixture trace shape (R-3)', () => {
  it('R-3: the fixture holds an ordered InputTrace with at most one event per tick', () => {
    // Arrange
    const fixture = readCandidateBFixture();

    // Act
    const ticks = fixture.trace.map((event) => event.tick);
    const kinds = fixture.trace.map((event) => event.action.kind);

    // Assert
    expect(fixture.id).toBe('candidate-b-001');
    expect(fixture.schemaVersion).toBe(1);
    expect(fixture.schemaVersion).toBe(REPLAY_SCHEMA_VERSION);
    expect(fixture.trace).toHaveLength(4);
    expect(ticks).toEqual([0, 1, 2, 3]);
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
      expect(CANDIDATE_B_ACTION_KINDS).toContain(kind);
    }
    expect(kinds).toEqual(['noop', 'resolve', 'reset', 'noop']);
  });
});

describe('candidate-b replay: fixture notes (R-4)', () => {
  it('R-4: the fixture notes state the predicted visible outcome', () => {
    // Arrange
    const fixture = readCandidateBFixture();

    // Act
    const notes = fixture.notes;

    // Assert
    expect(typeof notes).toBe('string');
    expect(notes.length).toBeGreaterThan(0);
    expect(notes).toContain('no-change');
    expect(notes).toContain('phase-changed');
    expect(notes).toContain('intensity');
    expect(notes).toContain('tick 1');
    expect(notes).toContain('811c9dc5');
  });
});

describe('candidate-b replay: repeatability (R-5)', () => {
  it('R-5: replaying the fixture twice produces identical normalized outcomes', () => {
    // Arrange
    const fixture = readCandidateBFixture();
    const pipeline = createCandidateBPipeline();

    // Act
    const first = replayCandidateB(fixture, pipeline);
    const second = replayCandidateB(fixture, pipeline);

    // Assert
    expect(first.outcome).toEqual(second.outcome);
    expect(compareOutcomes(first.outcome, second.outcome).equal).toBe(true);
    expect(first.divergedAtTick).toBeNull();
    expect(second.divergedAtTick).toBeNull();
  });
});

describe('candidate-b replay: fixture immutability (R-6)', () => {
  it('R-6: the replay does not mutate the fixture and returns a defensive trace copy', () => {
    // Arrange
    const fixture = readCandidateBFixture();
    const snapshot = structuredClone(fixture);

    // Act
    const result = replayCandidateB(fixture, createCandidateBPipeline());

    // Assert
    expect(fixture).toEqual(snapshot);
    expect(result.trace).not.toBe(fixture.trace);
    expect(result.trace).toEqual(fixture.trace);
  });
});
