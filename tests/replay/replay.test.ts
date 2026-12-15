/**
 * Replay harness suite (Sprint 1, Task 4): determinism, divergence localization,
 * the pre-step format gate, outcome comparison, entityDigest order-independence,
 * alternate seeds and the five-field LogicalOutcome shape.
 *
 * All tests are pure and synchronous: no timers, randomness, I/O, network or
 * mocks. Every test that needs a modified fixture builds a new object; the
 * shared REPLAY_BASIC_FIXTURE constant is never mutated.
 */

import { describe, expect, it } from 'vitest';

import {
  COUNTER_MAX,
  COUNTER_MIN,
  REPLAY_SCHEMA_VERSION,
  ReplayFormatError,
  compareOutcomes,
  createInitialState,
  divergedAtTick,
  normalize,
  runReplay,
} from '../../src/core/index.js';
import type {
  EntityState,
  InputEvent,
  InputTrace,
  LogicalOutcome,
  ReplayFixture,
  WorldState,
} from '../../src/core/index.js';
import { REPLAY_BASIC_FIXTURE } from '../fixtures/replay-basic.js';

/** Return a fresh deep copy of the shared basic fixture. */
function cloneBasicFixture(): ReplayFixture {
  return structuredClone(REPLAY_BASIC_FIXTURE);
}

/** Return a new fixture with a replaced trace; the input fixture is not mutated. */
function withTrace(fixture: ReplayFixture, trace: InputTrace): ReplayFixture {
  return { ...fixture, trace };
}

/** Build a neutral noop event at the given tick. */
function noopEventAt(tick: number): InputEvent {
  return { tick, action: { kind: 'noop', target: null, value: null } };
}

/** Run `run` and return the thrown value, failing the test when nothing is thrown. */
function captureError(run: () => void): unknown {
  try {
    run();
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the call to throw, but it returned normally');
}

/** Assert that `run` throws a ReplayFormatError and return the narrowed error. */
function expectReplayFormatError(run: () => void): ReplayFormatError {
  const error = captureError(run);
  expect(error).toBeInstanceOf(ReplayFormatError);
  if (!(error instanceof ReplayFormatError)) {
    throw new Error('Expected a ReplayFormatError instance');
  }
  return error;
}

describe('replay: determinism (AC-1)', () => {
  it('T-1: the same seed and trace replayed twice produce identical normalized outcomes', () => {
    // Arrange
    const fixture = cloneBasicFixture();

    // Act
    const first = runReplay(fixture);
    const second = runReplay(fixture);

    // Assert
    expect(compareOutcomes(first.outcome, second.outcome).equal).toBe(true);
    expect(first.outcome).toEqual(second.outcome);
    expect(first.divergedAtTick).toBeNull();
    expect(second.divergedAtTick).toBeNull();
    expect(first.fixtureId).toBe(fixture.id);
    expect(divergedAtTick([first.outcome], fixture.expected)).toBeNull();
  });

  it('T-2: runReplay does not mutate the fixture and returns a defensive trace copy', () => {
    // Arrange
    const fixture = cloneBasicFixture();
    const snapshot = structuredClone(fixture);

    // Act
    const result = runReplay(fixture);

    // Assert
    expect(fixture).toEqual(snapshot);
    expect(result.trace).not.toBe(fixture.trace);
    expect(result.trace).toEqual(fixture.trace);
  });
});

describe('replay: divergence (AC-2)', () => {
  it('T-3: a fixture with one changed input reports divergedAtTick at the first differing tick', () => {
    // Arrange
    const base = cloneBasicFixture();
    const changedTrace: InputTrace = base.trace.map((event) =>
      event.tick === 1
        ? { tick: 1, action: { kind: 'teleport', target: null, value: null } }
        : event,
    );
    const changed = withTrace(base, changedTrace);

    // Act
    const result = runReplay(changed);

    // Assert
    expect(result.divergedAtTick).toBe(1);
    expect(compareOutcomes(base.expected, result.outcome).equal).toBe(false);
    expect(result.outcome.tick).toBe(2);
    expect(result.outcome.counters['count']).toBe(2);
  });

  it('T-4: a value-only change diverges at the tick the fixture asserts', () => {
    // Arrange
    const base = cloneBasicFixture();
    const changedTrace: InputTrace = base.trace.map((event) =>
      event.tick === 1
        ? { tick: 1, action: { kind: 'increment', target: null, value: 5 } }
        : event,
    );
    const changed = withTrace(base, changedTrace);

    // Act
    const result = runReplay(changed);

    // Assert
    expect(result.divergedAtTick).toBe(base.expected.tick);
    expect(result.outcome.counters['count']).toBe(7);
  });
});

describe('replay: format gate (AC-3)', () => {
  it('T-5: a fixture with a mismatched schemaVersion throws ReplayFormatError', () => {
    // Arrange
    const bad: ReplayFixture = {
      ...cloneBasicFixture(),
      schemaVersion: REPLAY_SCHEMA_VERSION + 1,
    };

    // Act
    const error = expectReplayFormatError(() => {
      runReplay(bad);
    });

    // Assert
    expect(error.code).toBe('E-REPLAY-FORMAT');
    expect(error.detail).toContain('schemaVersion');
  });

  it('T-6: the schemaVersion gate runs before any state is created or stepped', () => {
    // Arrange
    const bad: ReplayFixture = {
      ...cloneBasicFixture(),
      schemaVersion: REPLAY_SCHEMA_VERSION + 1,
      seed: Number.NaN,
      start: { seed: Number.NaN },
    };

    // Act
    const error = expectReplayFormatError(() => {
      runReplay(bad);
    });

    // Assert
    expect(error.code).toBe('E-REPLAY-FORMAT');
  });

  it('T-7: a trace with descending or duplicate ticks throws ReplayFormatError', () => {
    // Arrange
    const base = cloneBasicFixture();
    const descending = withTrace(base, [noopEventAt(1), noopEventAt(0)]);
    const duplicate = withTrace(base, [noopEventAt(0), noopEventAt(0)]);

    // Act
    const descendingError = expectReplayFormatError(() => {
      runReplay(descending);
    });
    const duplicateError = expectReplayFormatError(() => {
      runReplay(duplicate);
    });

    // Assert
    expect(descendingError.code).toBe('E-REPLAY-FORMAT');
    expect(duplicateError.code).toBe('E-REPLAY-FORMAT');
  });

  it('T-8: a start.seed that differs from seed throws ReplayFormatError', () => {
    // Arrange
    const bad: ReplayFixture = { ...cloneBasicFixture(), start: { seed: 999 } };

    // Act
    const error = expectReplayFormatError(() => {
      runReplay(bad);
    });

    // Assert
    expect(error.code).toBe('E-REPLAY-FORMAT');
  });
});

describe('replay: compareOutcomes (AC-5)', () => {
  it('T-9: compareOutcomes reports equal true with no diffs for identical outcomes', () => {
    // Arrange
    const a = cloneBasicFixture().expected;
    const b = structuredClone(a);

    // Act
    const comparison = compareOutcomes(a, b);

    // Assert
    expect(comparison.equal).toBe(true);
    expect(comparison.diffs).toEqual([]);
  });

  it('T-10: compareOutcomes reports equal false with a diff naming the changed field', () => {
    // Arrange
    const a = cloneBasicFixture().expected;
    const b: LogicalOutcome = { ...structuredClone(a), counters: { count: 7 } };

    // Act
    const comparison = compareOutcomes(a, b);

    // Assert
    expect(comparison.equal).toBe(false);
    expect(comparison.diffs).toHaveLength(1);
    expect(comparison.diffs[0]).toContain('counters.count');
  });

  it('T-11: compareOutcomes names a changed flag and a changed phase', () => {
    // Arrange
    const a = cloneBasicFixture().expected;
    const b: LogicalOutcome = {
      ...structuredClone(a),
      phase: 'resolved',
      flags: { done: true },
    };

    // Act
    const comparison = compareOutcomes(a, b);

    // Assert
    expect(comparison.equal).toBe(false);
    expect(comparison.diffs.some((diff) => diff.includes('phase'))).toBe(true);
    expect(comparison.diffs.some((diff) => diff.includes('flags.done'))).toBe(true);
  });
});

describe('replay: entityDigest order-independence (AC-5)', () => {
  it('T-12: entityDigest is order-independent for equivalent entity sets', () => {
    // Arrange
    const base: WorldState = createInitialState(1);
    const entityA: EntityState = { id: 'a', kind: 'marker', props: { x: 1, y: 2 } };
    const entityB: EntityState = { id: 'b', kind: 'marker', props: { y: 2, x: 1 } };
    const stateForward: WorldState = { ...base, entities: { a: entityA, b: entityB } };
    const stateReverse: WorldState = { ...base, entities: { b: entityB, a: entityA } };

    // Act
    const forward = normalize(stateForward);
    const reverse = normalize(stateReverse);

    // Assert
    expect(forward.entityDigest).toBe(reverse.entityDigest);
    expect(forward.entityDigest).toMatch(/^[0-9a-f]{8}$/);
  });

  it('T-13: a different entity set produces a different entityDigest', () => {
    // Arrange
    const base: WorldState = createInitialState(1);
    const one: WorldState = {
      ...base,
      entities: { a: { id: 'a', kind: 'marker', props: { x: 1 } } },
    };
    const two: WorldState = {
      ...base,
      entities: { a: { id: 'a', kind: 'marker', props: { x: 2 } } },
    };

    // Act
    const first = normalize(one);
    const second = normalize(two);

    // Assert
    expect(first.entityDigest).not.toBe(second.entityDigest);
  });
});

describe('replay: alternate seeds (AC-6)', () => {
  it('T-14: alternate seeds satisfy the declared invariants', () => {
    // Arrange
    const seeds = [0, 1, -5, 4294967297, 9007199254740991];
    const base = cloneBasicFixture();

    // Act + Assert
    for (const seed of seeds) {
      const fixture: ReplayFixture = { ...base, seed, start: { seed } };
      const first = runReplay(fixture);
      const second = runReplay(fixture);

      expect(first.outcome).toEqual(second.outcome);
      expect(first.outcome.tick).toBe(3);
      expect(first.outcome.phase).toBe('active');

      const count = first.outcome.counters['count'] ?? Number.NaN;
      expect(Number.isFinite(count)).toBe(true);
      expect(count).toBeGreaterThanOrEqual(COUNTER_MIN);
      expect(count).toBeLessThanOrEqual(COUNTER_MAX);

      expect(first.outcome.entityDigest).toMatch(/^[0-9a-f]{8}$/);
      expect(Object.keys(first.outcome).sort()).toEqual([
        'counters',
        'entityDigest',
        'flags',
        'phase',
        'tick',
      ]);
    }
  });
});

describe('replay: LogicalOutcome shape (AC-4)', () => {
  it('T-15: the replayed outcome carries exactly the five LogicalOutcome fields', () => {
    // Arrange
    const fixture = cloneBasicFixture();

    // Act
    const result = runReplay(fixture);

    // Assert
    expect(Object.keys(result.outcome).sort()).toEqual([
      'counters',
      'entityDigest',
      'flags',
      'phase',
      'tick',
    ]);
    expect('rejected' in result.outcome).toBe(false);
    expect('positions' in result.outcome).toBe(false);
  });
});
