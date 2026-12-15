/**
 * Active pipeline integration suite (Sprint 2, Task 7).
 *
 * Proves the active pipeline contains only the selected candidate's module set
 * (candidate-a, the locked blind ruling's label B), the losing candidate
 * (candidate-b) is absent from the active pipeline while its fixture, module
 * directory and review record remain in `discovery/`, and the seed reaches its
 * expected outcomes as a full attempt, a different approach and a second
 * attempt after reset.
 *
 * All tests are pure and synchronous: no timers, randomness, network, mocks or
 * GUI. The only external state is fixture files read from disk.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  compareOutcomes,
  createContext,
  createInitialState,
  normalize,
  step,
  type Action,
  type LogicalOutcome,
  type ReplayFixture,
  type WorldState,
} from '../../src/core/index.js';
import { ACTIVE_CANDIDATE_ID, ACTIVE_PIPELINE } from '../../src/systems/index.js';
import {
  CANDIDATE_A_SYSTEM_ID,
  runCandidateAReplay,
  stepCandidateA,
} from '../../src/systems/candidate-a/index.js';
import { CANDIDATE_B_MODULE_ID } from '../../src/systems/candidate-b/index.js';
import { loadSeedFixture } from '../fixtures/seed.js';
import { readCandidateBFixture } from '../fixtures/candidate-b.js';

/** Repository root resolved from this module's location. */
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The seed's expected normalized outcome. */
const SEED_EXPECTED: LogicalOutcome = {
  phase: 'active',
  tick: 4,
  counters: { count: 4 },
  flags: {},
  entityDigest: '811c9dc5',
};

/** The different approach's expected normalized outcome. */
const DIFFERENT_APPROACH_EXPECTED: LogicalOutcome = {
  phase: 'active',
  tick: 4,
  counters: { count: 3 },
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

describe('active pipeline: selected candidate (A-1..A-2)', () => {
  it("A-1: the active pipeline contains only the selected candidate's module set", () => {
    // Arrange
    const ids = ACTIVE_PIPELINE.modules.map((module) => module.id);
    const [first] = ACTIVE_PIPELINE.modules;

    // Act
    const candidateId = ACTIVE_CANDIDATE_ID;

    // Assert
    expect(candidateId).toBe('candidate-a');
    expect(ACTIVE_PIPELINE.modules).toHaveLength(1);
    expect(ids).toEqual(['candidate-a']);
    expect(ids).toEqual([CANDIDATE_A_SYSTEM_ID]);
    expect(first).toBeDefined();
    expect(first?.order).toBe(100);
  });

  it("A-2: the losing candidate's module is absent from the active pipeline", () => {
    // Arrange
    const ids = ACTIVE_PIPELINE.modules.map((module) => module.id);
    const indexSource = readFileSync(join(REPO_ROOT, 'src', 'systems', 'index.ts'), 'utf8');

    // Act
    const containsLosingId = ids.includes(CANDIDATE_B_MODULE_ID);
    const containsLosingName = ids.some((id) => id.includes('candidate-b'));

    // Assert
    expect(containsLosingId).toBe(false);
    expect(containsLosingName).toBe(false);
    expect(indexSource).not.toContain('candidate-b');
  });
});

describe('active pipeline: losing candidate preserved (A-3)', () => {
  it("A-3: the losing candidate's fixture and record remain in discovery/", () => {
    // Arrange
    const fixturePath = join(REPO_ROOT, 'discovery', 'replays', 'candidate-b-001.json');
    const moduleDir = join(REPO_ROOT, 'src', 'systems', 'candidate-b');
    const rulingPath = join(REPO_ROOT, 'discovery', 'reviews', 'ruling.md');
    const keyPath = join(REPO_ROOT, 'discovery', 'reviews', 'ab-key.revealed.json');

    // Act
    const fixture = readCandidateBFixture();
    const exists = [fixturePath, moduleDir, rulingPath, keyPath].map((path) => existsSync(path));

    // Assert
    expect(exists).toEqual([true, true, true, true]);
    expect(fixture.id).toBe('candidate-b-001');
    expect(fixture.seed).toBe(7);
  });
});

describe('active pipeline: seed attempt outcomes (A-4..A-7)', () => {
  it('A-4: the seed replays a full attempt to its expected outcome', () => {
    // Arrange
    const fixture = loadSeedFixture();

    // Act
    const result = runCandidateAReplay(fixture, ACTIVE_PIPELINE);

    // Assert
    expect(result.fixtureId).toBe('seed-001');
    expect(result.divergedAtTick).toBeNull();
    expect(compareOutcomes(fixture.expected, result.outcome).equal).toBe(true);
    expect(result.outcome).toEqual(SEED_EXPECTED);
    expect(result.cues).toHaveLength(4);
  });

  it('A-5: a different approach reaches its expected outcome', () => {
    // Arrange
    const differentFixture: ReplayFixture = {
      id: 'seed-001-different-approach',
      schemaVersion: 1,
      seed: 7,
      start: { seed: 7 },
      trace: [
        { tick: 0, action: { kind: 'increment', target: null, value: 2 } },
        { tick: 1, action: { kind: 'noop', target: null, value: null } },
        { tick: 2, action: { kind: 'increment', target: null, value: 1 } },
        { tick: 3, action: { kind: 'noop', target: null, value: null } },
      ],
      expected: DIFFERENT_APPROACH_EXPECTED,
      notes: 'different approach over the selected candidate action set',
    };

    // Act
    const result = runCandidateAReplay(differentFixture, ACTIVE_PIPELINE);

    // Assert
    expect(result.divergedAtTick).toBeNull();
    expect(compareOutcomes(DIFFERENT_APPROACH_EXPECTED, result.outcome).equal).toBe(true);
    expect(result.outcome).toEqual(DIFFERENT_APPROACH_EXPECTED);
    expect(compareOutcomes(SEED_EXPECTED, result.outcome).equal).toBe(false);
  });

  it('A-6: a second attempt after reset reaches the expected outcome', () => {
    // Arrange
    const fixture = loadSeedFixture();
    const ctx = createContext(7);
    const start = createInitialState(7);
    const resolveAction: Action = { kind: 'resolve', target: null, value: null };
    const resetAction: Action = { kind: 'reset', target: null, value: null };

    // Act
    const resolved = step(start, resolveAction, ctx);
    const reset = step(resolved.state, resetAction, ctx);
    const second = runCandidateAReplay(fixture, ACTIVE_PIPELINE);

    // Assert
    expect(resolved.state.phase).toBe('resolved');
    expect(reset.state).toEqual(SHARED_START_STATE);
    expect(normalize(reset.state)).toEqual(normalize(start));
    expect(second.divergedAtTick).toBeNull();
    expect(second.outcome).toEqual(SEED_EXPECTED);
  });

  it('A-7: the active pipeline rejects a reset action as unknown-action and leaves the state unchanged', () => {
    // Arrange
    const state = createInitialState(7);
    const ctx = createContext(7);
    const resetAction: Action = { kind: 'reset', target: null, value: null };

    // Act
    const result = stepCandidateA(state, resetAction, ctx, ACTIVE_PIPELINE);

    // Assert
    expect(result.state).toBe(state);
    expect(result.outcome.rejected).toBe('unknown-action');
    expect(result.outcome).toEqual({ ...normalize(state), rejected: 'unknown-action' });
  });
});
