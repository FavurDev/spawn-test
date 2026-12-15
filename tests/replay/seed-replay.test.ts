/**
 * Seed replay suite (Sprint 2, Task 7): the seed replay fixture reproduces the
 * same normalized outcome on repeated runs through the active pipeline, matches
 * the selected candidate's recorded expected outcome, and is well formed.
 *
 * All tests are pure and synchronous: no timers, randomness, network, mocks or
 * GUI. Fixtures are read from disk through the shared readers, each returning a
 * fresh object graph per call.
 */

import { describe, expect, it } from 'vitest';

import {
  REPLAY_SCHEMA_VERSION,
  compareOutcomes,
  createInitialState,
  normalize,
  type LogicalOutcome,
} from '../../src/core/index.js';
import { ACTIVE_PIPELINE } from '../../src/systems/index.js';
import {
  CANDIDATE_A_ACTION_KINDS,
  CANDIDATE_A_START_SEED,
  runCandidateAReplay,
} from '../../src/systems/candidate-a/index.js';
import { loadCandidateAFixture } from '../fixtures/candidate-a.js';
import { loadSeedFixture } from '../fixtures/seed.js';

/** The brief's shared starting condition, normalized. */
const SHARED_START_OUTCOME: LogicalOutcome = {
  phase: 'active',
  tick: 0,
  counters: {},
  flags: {},
  entityDigest: '811c9dc5',
};

describe('seed replay: repeated runs (S-1..S-2)', () => {
  it('S-1: replaying the seed twice produces identical normalized outcomes', () => {
    // Arrange
    const fixture = loadSeedFixture();

    // Act
    const first = runCandidateAReplay(fixture, ACTIVE_PIPELINE);
    const second = runCandidateAReplay(fixture, ACTIVE_PIPELINE);

    // Assert
    expect(compareOutcomes(first.outcome, second.outcome).equal).toBe(true);
    expect(first.outcome).toEqual(second.outcome);
    expect(first.divergedAtTick).toBeNull();
    expect(second.divergedAtTick).toBeNull();
  });

  it("S-2: the seed replays to its expected outcome and matches candidate-a-001's expected outcome", () => {
    // Arrange
    const seed = loadSeedFixture();
    const candidateA = loadCandidateAFixture();

    // Act
    const seedResult = runCandidateAReplay(seed, ACTIVE_PIPELINE);
    const candidateAResult = runCandidateAReplay(candidateA);

    // Assert
    expect(seedResult.fixtureId).toBe('seed-001');
    expect(compareOutcomes(seed.expected, seedResult.outcome).equal).toBe(true);
    expect(seed.expected).toEqual(candidateA.expected);
    expect(seedResult.outcome).toEqual(candidateAResult.outcome);
  });
});

describe('seed replay: fixture shape (S-3..S-4)', () => {
  it('S-3: the seed fixture declares the shared starting condition and required fields', () => {
    // Arrange
    const seed = loadSeedFixture();

    // Act
    const ticks = seed.trace.map((event) => event.tick);
    const kinds = seed.trace.map((event) => event.action.kind);
    const initialOutcome = normalize(createInitialState(seed.seed));

    // Assert
    expect(seed.id).toBe('seed-001');
    expect(seed.schemaVersion).toBe(REPLAY_SCHEMA_VERSION);
    expect(seed.seed).toBe(7);
    expect(seed.seed).toBe(CANDIDATE_A_START_SEED);
    expect(seed.start.seed).toBe(seed.seed);
    expect(initialOutcome).toEqual(SHARED_START_OUTCOME);
    expect(seed.trace).toHaveLength(4);
    expect(ticks).toEqual([0, 1, 2, 3]);
    for (const kind of kinds) {
      expect(CANDIDATE_A_ACTION_KINDS).toContain(kind);
    }
  });

  it('S-4: the seed notes name the selected candidate and the predicted visible outcome', () => {
    // Arrange
    const seed = loadSeedFixture();

    // Act
    const notes = seed.notes;

    // Assert
    expect(notes).toContain('candidate-a');
    expect(notes).toContain('counter-changed');
    expect(notes).toContain('no-change');
    expect(notes).toContain('intensity');
  });
});

describe('seed replay: adapter pipeline (S-5)', () => {
  it('S-5: seed-001 replayed through ACTIVE_PIPELINE matches the fixture\'s expected outcome', () => {
    // Arrange
    const fixture = loadSeedFixture();

    // Act
    const result = runCandidateAReplay(fixture, ACTIVE_PIPELINE);

    // Assert
    expect(result.fixtureId).toBe('seed-001');
    expect(result.divergedAtTick).toBeNull();
    expect(compareOutcomes(fixture.expected, result.outcome).equal).toBe(true);
    expect(result.outcome.phase).toBe('active');
    expect(result.outcome.tick).toBe(4);
    expect(result.outcome.counters['count']).toBe(4);
    expect(result.outcome.flags).toEqual({});
    expect(result.outcome.entityDigest).toBe('811c9dc5');
  });
});