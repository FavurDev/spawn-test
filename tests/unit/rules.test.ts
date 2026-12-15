import { describe, expect, it } from 'vitest';

import {
  ACTION_KINDS,
  COUNTER_MAX,
  COUNTER_MIN,
  CoreInvariantError,
  createContext,
  createInitialState,
  normalize,
  step,
} from '../../src/core/index.js';
import type { Action, WorldState } from '../../src/core/index.js';

/** Build a neutral action with an explicit value (null means "no magnitude"). */
function makeAction(kind: string, value: number | null = null): Action {
  return { kind, target: null, value };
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

/** Assert that `run` throws a CoreInvariantError and return the narrowed error. */
function expectCoreInvariantError(run: () => void): CoreInvariantError {
  const error = captureError(run);
  expect(error).toBeInstanceOf(CoreInvariantError);
  if (!(error instanceof CoreInvariantError)) {
    throw new Error('Expected a CoreInvariantError instance');
  }
  return error;
}

describe('rules: createInitialState', () => {
  it('createInitialState returns an active state at tick 0 with the given seed', () => {
    // Arrange
    const seed = 123;

    // Act
    const state = createInitialState(seed);

    // Assert
    expect(state.phase).toBe('active');
    expect(state.tick).toBe(0);
    expect(state.seed).toBe(123);
    expect(state.schemaVersion).toBe(1);
    expect(state.entities).toEqual({});
    expect(state.counters).toEqual({});
    expect(state.flags).toEqual({});
  });

  it('createInitialState stores a negative or large finite seed verbatim', () => {
    // Arrange
    const seeds = [-5, 9007199254740991];

    // Act + Assert
    for (const seed of seeds) {
      expect(createInitialState(seed).seed).toBe(seed);
    }
  });

  it('createInitialState throws CoreInvariantError for a non-finite seed', () => {
    // Arrange
    const badSeeds = [Number.NaN, Number.POSITIVE_INFINITY];

    // Act + Assert
    for (const badSeed of badSeeds) {
      const error = expectCoreInvariantError(() => createInitialState(badSeed));
      expect(error.code).toBe('E-CORE-INVARIANT');
    }
  });
});

describe('rules: neutral transitions', () => {
  it('noop advances tick by 1 and changes nothing else', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);

    // Act
    const result = step(state, makeAction('noop'), ctx);

    // Assert
    expect(result.outcome.rejected).toBeNull();
    expect(result.state.tick).toBe(1);
    expect(result.state.counters).toEqual(state.counters);
    expect(result.state.phase).toBe('active');
  });

  it('increment adds the supplied value to counters.count and advances tick', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);

    // Act
    const result = step(state, makeAction('increment', 3), ctx);

    // Assert
    expect(result.outcome.rejected).toBeNull();
    expect(result.state.tick).toBe(1);
    expect(result.state.counters['count']).toBe(3);
  });

  it('increment with value null defaults to 1', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);

    // Act
    const result = step(state, makeAction('increment', null), ctx);

    // Assert
    expect(result.state.counters['count']).toBe(1);
  });

  it('resolve sets phase to resolved and advances tick', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);

    // Act
    const result = step(state, makeAction('resolve'), ctx);

    // Assert
    expect(result.outcome.rejected).toBeNull();
    expect(result.state.phase).toBe('resolved');
    expect(result.state.tick).toBe(1);
  });

  it('null action advances tick by 1 and is not a rejection', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);

    // Act
    const result = step(state, null, ctx);

    // Assert
    expect(result.outcome.rejected).toBeNull();
    expect(result.state.tick).toBe(1);
  });
});

describe('rules: rejected actions', () => {
  it("unknown action kind leaves state unchanged and records rejected 'unknown-action'", () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);

    // Act
    const result = step(state, makeAction('teleport'), ctx);

    // Assert
    expect(result.state).toBe(state);
    expect(result.outcome.rejected).toBe('unknown-action');
    expect(result.outcome.tick).toBe(state.tick);
  });

  it('malformed action (non-string kind) is rejected as unknown-action without throwing', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);
    const malformed = { kind: 42, target: null, value: null } as unknown as Action;

    // Act
    const result = step(state, malformed, ctx);

    // Assert
    expect(result.state).toBe(state);
    expect(result.outcome.rejected).toBe('unknown-action');
  });

  it('action on a resolved attempt is rejected as attempt-resolved', () => {
    // Arrange
    const ctx = createContext(1);
    const resolved = step(createInitialState(1), makeAction('resolve'), ctx).state;

    // Act
    const result = step(resolved, makeAction('noop'), ctx);

    // Assert
    expect(result.state).toBe(resolved);
    expect(result.outcome.rejected).toBe('attempt-resolved');
  });

  it('reset on an active attempt is rejected as reset-while-active', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);

    // Act
    const result = step(state, makeAction('reset'), ctx);

    // Assert
    expect(result.state).toBe(state);
    expect(result.outcome.rejected).toBe('reset-while-active');
  });

  it('increment with a non-finite value is rejected as invalid-value', () => {
    // Arrange
    const state = createInitialState(1);
    const ctx = createContext(1);
    const badValues = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

    // Act + Assert
    for (const badValue of badValues) {
      const result = step(state, makeAction('increment', badValue), ctx);
      expect(result.state).toBe(state);
      expect(result.outcome.rejected).toBe('invalid-value');
    }
  });
});

describe('rules: reset', () => {
  it('reset on a resolved attempt returns a fresh active state with per-attempt state cleared', () => {
    // Arrange
    const ctx = createContext(9);
    const incremented = step(createInitialState(9), makeAction('increment', 7), ctx).state;
    const resolved = step(incremented, makeAction('resolve'), ctx).state;

    // Act
    const result = step(resolved, makeAction('reset'), ctx);

    // Assert
    expect(result.outcome.rejected).toBeNull();
    expect(result.state.phase).toBe('active');
    expect(result.state.tick).toBe(0);
    expect(result.state.seed).toBe(9);
    expect(result.state.counters).toEqual({});
    expect(result.state.flags).toEqual({});
    expect(result.state.entities).toEqual({});
  });
});

describe('rules: determinism and repeated input', () => {
  it('the same seed and ordered action sequence stepped twice produce identical normalized outcomes', () => {
    // Arrange
    const seed = 2024;
    const sequence: Action[] = [
      makeAction('noop'),
      makeAction('increment', 2),
      makeAction('increment', null),
      makeAction('noop'),
      makeAction('resolve'),
      makeAction('reset'),
      makeAction('increment', 1),
    ];

    // Act
    const runOnce = (): { outcomes: ReturnType<typeof normalize>[]; final: WorldState } => {
      const ctx = createContext(seed);
      let state = createInitialState(seed);
      const outcomes: ReturnType<typeof normalize>[] = [];
      for (const action of sequence) {
        state = step(state, action, ctx).state;
        outcomes.push(normalize(state));
      }
      return { outcomes, final: state };
    };
    const runA = runOnce();
    const runB = runOnce();

    // Assert
    expect(normalize(runA.final)).toEqual(normalize(runB.final));
    expect(runA.outcomes).toEqual(runB.outcomes);
  });

  it('repeated identical increment on consecutive ticks accumulates deterministically', () => {
    // Arrange
    const ctx = createContext(1);
    let state = createInitialState(1);
    const rejections: (string | null)[] = [];

    // Act
    for (let index = 0; index < 3; index += 1) {
      const result = step(state, makeAction('increment', 1), ctx);
      state = result.state;
      rejections.push(result.outcome.rejected);
    }

    // Assert
    expect(state.tick).toBe(3);
    expect(state.counters['count']).toBe(3);
    expect(rejections).toEqual([null, null, null]);
  });

  it('boundary values zero, maximum and negative are handled without non-finite numbers', () => {
    // Arrange
    const ctx = createContext(1);
    const start = createInitialState(1);

    // Act
    const zero = step(start, makeAction('increment', 0), ctx).state;
    const atMax = step(start, makeAction('increment', COUNTER_MAX), ctx).state;
    const clampedAbove = step(atMax, makeAction('increment', 1), ctx).state;
    const atMin = step(start, makeAction('increment', COUNTER_MIN), ctx).state;
    const clampedBelow = step(atMin, makeAction('increment', -1), ctx).state;

    // Assert
    expect(zero.counters['count']).toBe(0);
    expect(atMax.counters['count']).toBe(COUNTER_MAX);
    expect(clampedAbove.counters['count']).toBe(COUNTER_MAX);
    expect(atMin.counters['count']).toBe(COUNTER_MIN);
    expect(clampedBelow.counters['count']).toBe(COUNTER_MIN);
    for (const state of [zero, atMax, clampedAbove, atMin, clampedBelow]) {
      for (const value of Object.values(state.counters)) {
        expect(Number.isFinite(value)).toBe(true);
      }
    }
  });
});

describe('rules: normalize and invariants', () => {
  it('normalize returns exactly the five LogicalOutcome fields and never mutates state', () => {
    // Arrange
    const state = createInitialState(1);

    // Act
    const outcome = normalize(state);

    // Assert
    expect(Object.keys(outcome).sort()).toEqual([
      'counters',
      'entityDigest',
      'flags',
      'phase',
      'tick',
    ]);
    expect('rejected' in outcome).toBe(false);
    expect(outcome.entityDigest).toMatch(/^[0-9a-f]{8}$/);
    expect(state).toEqual(createInitialState(1));
  });

  it('normalize throws CoreInvariantError for a violated state invariant', () => {
    // Arrange
    const broken = { ...createInitialState(1), schemaVersion: 999 };

    // Act + Assert
    const error = expectCoreInvariantError(() => normalize(broken));
    expect(error.code).toBe('E-CORE-INVARIANT');
  });

  it('step never mutates the input state', () => {
    // Arrange
    const state = createInitialState(1);
    const snapshot = structuredClone(state);
    const ctx = createContext(1);

    // Act
    step(state, makeAction('increment', 5), ctx);

    // Assert
    expect(state).toEqual(snapshot);
  });

  it('ACTION_KINDS is exactly the four neutral action kinds', () => {
    // Arrange + Act + Assert
    expect(ACTION_KINDS).toEqual(['noop', 'increment', 'resolve', 'reset']);
  });
});
