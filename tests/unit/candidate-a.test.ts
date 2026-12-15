/**
 * Candidate A unit suite (Sprint 2, Task 3): each action transition, repeated
 * input, edge values, out-of-set rejection, module removal, cue derivation and
 * purity.
 *
 * All tests are pure and synchronous: no timers, randomness, network, mocks or
 * GUI. The only external state is the fixture file read through
 * `loadCandidateAFixture()`, which returns a fresh object per call.
 */

import { describe, expect, it } from 'vitest';

import {
  COUNTER_MAX,
  COUNTER_MIN,
  advance,
  compareOutcomes,
  createContext,
  createInitialState,
  type Action,
  type DeterministicContext,
  type ReplayFixture,
  type StepOutcome,
  type WorldState,
} from '../../src/core/index.js';
import { createPipeline } from '../../src/systems/index.js';
import {
  CANDIDATE_A_ACTION_KINDS,
  CANDIDATE_A_CUE_KINDS,
  CANDIDATE_A_SYSTEM_ID,
  CANDIDATE_A_SYSTEM_ORDER,
  candidateASystem,
  createCandidateAPipeline,
  deriveCandidateACue,
  runCandidateAReplay,
  stepCandidateA,
  withCandidateAAction,
  type CandidateACue,
} from '../../src/systems/candidate-a/index.js';
import { describeOutcome } from '../../src/presentation/cues.js';
import { loadCandidateAFixture } from '../fixtures/candidate-a.js';

/** The shared starting seed from the candidate brief. */
const SEED = 7;

/** Build an `increment` action carrying the given value. */
function incrementAction(value: number | null): Action {
  return { kind: 'increment', target: null, value };
}

/** Build a `noop` action. */
function noopAction(): Action {
  return { kind: 'noop', target: null, value: null };
}

/** One recorded tick of the fixture trace: pre-state, post-state, outcome and cue. */
interface TickRecord {
  prev: WorldState;
  next: WorldState;
  outcome: StepOutcome;
  cue: CandidateACue;
}

/**
 * Step the fixture trace through `stepCandidateA` exactly as the replay route
 * does, returning one record per tick.
 */
function stepFixtureTrace(fixture: ReplayFixture): TickRecord[] {
  const pipeline = createCandidateAPipeline();
  let state = createInitialState(fixture.seed);
  let ctx: DeterministicContext = createContext(fixture.seed);
  const records: TickRecord[] = [];
  let cursor = 0;

  const lastEvent = fixture.trace[fixture.trace.length - 1];
  const lastEventTick = lastEvent === undefined ? -1 : lastEvent.tick;
  const stepCount = Math.max(fixture.expected.tick, lastEventTick + 1);

  for (let t = 0; t < stepCount; t += 1) {
    let action: Action | null = null;
    const event = fixture.trace[cursor];
    if (event !== undefined && event.tick === t) {
      action = event.action;
      cursor += 1;
    }
    const prev = state;
    const result = stepCandidateA(state, action, ctx, pipeline);
    state = result.state;
    ctx = advance(ctx);
    records.push({
      prev,
      next: state,
      outcome: result.outcome,
      cue: deriveCandidateACue(prev, state),
    });
  }

  return records;
}

describe('candidate A: action transitions (T-1..T-6)', () => {
  it('T-1: increment with value 1 produces count 1 and tick 1', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, incrementAction(1), ctx, pipeline);

    // Assert
    expect(result.state.tick).toBe(1);
    expect(result.state.counters['count']).toBe(1);
    expect(result.state.phase).toBe('active');
    expect(result.outcome.rejected).toBeNull();
  });

  it('T-2: increment with value null defaults to 1', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, incrementAction(null), ctx, pipeline);

    // Assert
    expect(result.state.counters['count']).toBe(1);
    expect(result.state.tick).toBe(1);
  });

  it('T-3: increment with value 2 adds 2', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, incrementAction(2), ctx, pipeline);

    // Assert
    expect(result.state.counters['count']).toBe(2);
    expect(result.state.tick).toBe(1);
  });

  it('T-4: noop advances tick and leaves counters unchanged', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, noopAction(), ctx, pipeline);

    // Assert
    expect(result.state.tick).toBe(1);
    expect(result.state.counters).toEqual({});
    expect(result.outcome.rejected).toBeNull();
  });

  it('T-5: null action advances tick and leaves counters unchanged', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, null, ctx, pipeline);

    // Assert
    expect(result.state.tick).toBe(1);
    expect(result.state.counters).toEqual({});
  });

  it('T-6: stepCandidateA does not mutate the input state', () => {
    // Arrange
    const state = createInitialState(SEED);
    const before = structuredClone(state);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, incrementAction(1), ctx, pipeline);

    // Assert
    expect(state).toEqual(before);
    expect(result.state).not.toBe(state);
  });
});

describe('candidate A: repeated input (T-7..T-8)', () => {
  it('T-7: two consecutive increments accumulate', () => {
    // Arrange
    const state0 = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const r1 = stepCandidateA(state0, incrementAction(1), ctx, pipeline);
    const r2 = stepCandidateA(r1.state, incrementAction(1), advance(ctx), pipeline);

    // Assert
    expect(r2.state.counters['count']).toBe(2);
    expect(r2.state.tick).toBe(2);
  });

  it('T-8: two consecutive noops advance tick twice and leave counters unchanged', () => {
    // Arrange
    const state0 = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const r1 = stepCandidateA(state0, noopAction(), ctx, pipeline);
    const r2 = stepCandidateA(r1.state, noopAction(), advance(ctx), pipeline);

    // Assert
    expect(r2.state.tick).toBe(2);
    expect(r2.state.counters).toEqual({});
  });
});

describe('candidate A: edge values (T-9..T-13)', () => {
  it('T-9: increment with value 0 sets count to 0 and tick to 1', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, incrementAction(0), ctx, pipeline);

    // Assert
    expect(result.state.counters['count']).toBe(0);
    expect(Number.isFinite(result.state.counters['count'])).toBe(true);
    expect(result.state.tick).toBe(1);
  });

  it('T-10: increment with value COUNTER_MAX clamps and a further increment stays at COUNTER_MAX', () => {
    // Arrange
    const state0 = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const r1 = stepCandidateA(state0, incrementAction(COUNTER_MAX), ctx, pipeline);
    const r2 = stepCandidateA(r1.state, incrementAction(1), advance(ctx), pipeline);

    // Assert
    expect(r1.state.counters['count']).toBe(COUNTER_MAX);
    expect(r2.state.counters['count']).toBe(COUNTER_MAX);
    expect(Number.isFinite(r2.state.counters['count'])).toBe(true);
  });

  it('T-11: increment with value -2 * COUNTER_MAX clamps at COUNTER_MIN', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, incrementAction(-2 * COUNTER_MAX), ctx, pipeline);

    // Assert
    expect(result.state.counters['count']).toBe(COUNTER_MIN);
    expect(Number.isFinite(result.state.counters['count'])).toBe(true);
  });

  it('T-12: increment with value -5 sets count to -5', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const result = stepCandidateA(state, incrementAction(-5), ctx, pipeline);

    // Assert
    expect(result.state.counters['count']).toBe(-5);
    expect(result.state.tick).toBe(1);
  });

  it('T-13: increment with a non-finite value is rejected and the state is unchanged', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();
    const values = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

    // Act + Assert
    for (const value of values) {
      const result = stepCandidateA(state, incrementAction(value), ctx, pipeline);

      expect(result.state).toBe(state);
      expect(result.outcome.rejected).toBe('invalid-value');
      expect(Object.values(result.state.counters).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('candidate A: action-set rejection (T-14..T-15)', () => {
  it("T-14: an action outside candidate A's action set is rejected and the state is unchanged", () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);
    const pipeline = createCandidateAPipeline();
    const kinds = ['resolve', 'reset', 'teleport'];

    // Act + Assert
    for (const kind of kinds) {
      const result = stepCandidateA(state, { kind, target: null, value: null }, ctx, pipeline);

      expect(CANDIDATE_A_ACTION_KINDS).not.toContain(kind);
      expect(result.state).toBe(state);
      expect(result.outcome.rejected).toBe('unknown-action');
      expect(result.outcome.tick).toBe(state.tick);
      expect(result.outcome.counters).toEqual(state.counters);
    }
  });

  it("T-15: the module itself rejects an action outside candidate A's action set", () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = withCandidateAAction(createContext(SEED), {
      kind: 'resolve',
      target: null,
      value: null,
    });

    // Act
    const result = candidateASystem.apply(state, ctx);

    // Assert
    expect(result).toBe(state);
  });
});

describe('candidate A: module removal changes the fixture outcome (T-16..T-17)', () => {
  it("T-16: removing candidate A's module from its pipeline changes the fixture outcome", () => {
    // Arrange
    const fixture = loadCandidateAFixture();
    const fullPipeline = createCandidateAPipeline();
    const emptyPipeline = createPipeline([]);

    // Act
    const full = runCandidateAReplay(fixture, fullPipeline);
    const removed = runCandidateAReplay(fixture, emptyPipeline);

    // Assert
    expect(compareOutcomes(fixture.expected, full.outcome).equal).toBe(true);
    expect(compareOutcomes(fixture.expected, removed.outcome).equal).toBe(false);
    expect(removed.outcome.tick).toBe(0);
    expect(removed.outcome.counters).toEqual({});
    expect(removed.divergedAtTick).not.toBeNull();
  });

  it("T-17: candidate A's pipeline contains exactly candidate A's module", () => {
    // Arrange
    const pipeline = createCandidateAPipeline();

    // Act
    const ids = pipeline.modules.map((module) => module.id);
    const orders = pipeline.modules.map((module) => module.order);

    // Assert
    expect(ids).toEqual([CANDIDATE_A_SYSTEM_ID]);
    expect(orders).toEqual([CANDIDATE_A_SYSTEM_ORDER]);
  });
});

describe('candidate A: cue derivation (T-18..T-21)', () => {
  it('T-18: increment produces counter-changed with intensity 1, subject null, label null', () => {
    // Arrange
    const prev = createInitialState(SEED);
    const next = stepCandidateA(prev, incrementAction(1), createContext(SEED), createCandidateAPipeline()).state;

    // Act
    const cue = deriveCandidateACue(prev, next);

    // Assert
    expect(cue).toEqual({ kind: 'counter-changed', subject: null, intensity: 1, label: null });
  });

  it('T-19: noop produces no-change with intensity 0, subject null, label null', () => {
    // Arrange
    const prev = createInitialState(SEED);
    const next = stepCandidateA(prev, noopAction(), createContext(SEED), createCandidateAPipeline()).state;

    // Act
    const cue = deriveCandidateACue(prev, next);

    // Assert
    expect(cue).toEqual({ kind: 'no-change', subject: null, intensity: 0, label: null });
  });

  it('T-20: deriveCandidateACue matches describeOutcome for every tick of the recorded trace', () => {
    // Arrange
    const fixture = loadCandidateAFixture();
    const records = stepFixtureTrace(fixture);

    // Act
    const shared = records.map((record) => describeOutcome(record.prev, record.next, record.outcome));

    // Assert
    expect(records.length).toBeGreaterThan(0);
    for (const [index, record] of records.entries()) {
      expect(record.cue).toEqual(shared[index]);
    }
  });

  it('T-21: every cue kind produced is in CANDIDATE_A_CUE_KINDS', () => {
    // Arrange
    const fixture = loadCandidateAFixture();
    const cues = stepFixtureTrace(fixture).map((record) => record.cue);

    // Act + Assert
    expect(cues.length).toBeGreaterThan(0);
    for (const cue of cues) {
      expect(CANDIDATE_A_CUE_KINDS).toContain(cue.kind);
    }
  });
});

describe('candidate A: purity (T-22..T-24)', () => {
  it('T-22: applying the same state and equal contexts twice yields equal results', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctxA = createContext(SEED);
    const ctxB = createContext(SEED);
    const pipeline = createCandidateAPipeline();

    // Act
    const r1 = stepCandidateA(state, incrementAction(1), ctxA, pipeline);
    const r2 = stepCandidateA(state, incrementAction(1), ctxB, pipeline);

    // Assert
    expect(r1.state).toEqual(r2.state);
    expect(r1.outcome).toEqual(r2.outcome);
  });

  it('T-23: candidateASystem.apply does not mutate the input state', () => {
    // Arrange
    const state = createInitialState(SEED);
    const before = structuredClone(state);
    const ctx = withCandidateAAction(createContext(SEED), incrementAction(1));

    // Act
    const result = candidateASystem.apply(state, ctx);

    // Assert
    expect(state).toEqual(before);
    expect(result).not.toBe(state);
  });

  it('T-24: candidateASystem.apply with a plain context (no carried action) returns the state unchanged', () => {
    // Arrange
    const state = createInitialState(SEED);
    const ctx = createContext(SEED);

    // Act
    const result = candidateASystem.apply(state, ctx);

    // Assert
    expect(result).toBe(state);
  });
});
