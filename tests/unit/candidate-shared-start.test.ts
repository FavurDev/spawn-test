/**
 * Shared starting-condition unit test (Sprint 2, Task 6): AC-3.
 *
 * Proves that the two delivered candidate fixtures declare the identical
 * starting condition (`start` and `seed`) and that both seeds resolve to the
 * same initial normalized outcome through the deterministic core.
 *
 * Pure, synchronous and headless: the only external state is the two fixture
 * files on disk, read through the existing fixture readers. No mocks, no
 * timers, no network.
 */

import { describe, expect, it } from 'vitest';

import { createInitialState, normalize } from '../../src/core/index.js';
import { CANDIDATE_A_START_SEED } from '../../src/systems/candidate-a/index.js';
import { CANDIDATE_B_START_SEED } from '../../src/systems/candidate-b/index.js';
import { loadCandidateAFixture } from '../fixtures/candidate-a.js';
import { readCandidateBFixture } from '../fixtures/candidate-b.js';

/** Load both candidate fixtures through their existing readers (fresh objects). */
function loadBothFixtures() {
  return {
    fixtureA: loadCandidateAFixture(),
    fixtureB: readCandidateBFixture(),
  };
}

describe('candidate shared starting condition (S-1)', () => {
  it('S-1: both fixtures declare the identical starting condition', () => {
    // Arrange
    const { fixtureA, fixtureB } = loadBothFixtures();

    // Act + Assert
    expect(fixtureA.start).toEqual(fixtureB.start);
    expect(fixtureA.seed).toBe(fixtureB.seed);
    expect(fixtureA.start.seed).toBe(fixtureA.seed);
    expect(fixtureB.start.seed).toBe(fixtureB.seed);
  });
});

describe('candidate shared starting condition (S-2)', () => {
  it('S-2: both fixtures start from the shared seed and the same initial normalized outcome', () => {
    // Arrange
    const { fixtureA, fixtureB } = loadBothFixtures();

    // Act
    const outcomeA = normalize(createInitialState(fixtureA.seed));
    const outcomeB = normalize(createInitialState(fixtureB.seed));

    // Assert
    expect(fixtureA.seed).toBe(CANDIDATE_A_START_SEED);
    expect(fixtureB.seed).toBe(CANDIDATE_B_START_SEED);
    expect(CANDIDATE_A_START_SEED).toBe(CANDIDATE_B_START_SEED);
    expect(outcomeA).toEqual(outcomeB);
    expect(outcomeA.tick).toBe(0);
    expect(outcomeA.phase).toBe('active');
  });
});
