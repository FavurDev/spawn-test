/**
 * Candidate B unit suite (Sprint 2, Task 4): each action transition, repeated
 * input, edge values, out-of-set rejection, module removal, module identity and
 * purity, and the candidate cue derivation.
 *
 * All tests are pure and synchronous: no timers, randomness, network, mocks or
 * GUI. The only external state is the fixture file read through
 * `readCandidateBFixture()`, which returns a fresh object per call.
 */

import { describe, expect, it } from 'vitest';

import {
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
import { createPipeline, type Pipeline, type SystemModule } from '../../src/systems/index.js';
import {
  CANDIDATE_B_ACTION_KINDS,
  CANDIDATE_B_CUE_KINDS,
  CANDIDATE_B_FIXTURE_ID,
  CANDIDATE_B_FIXTURE_PATH,
  CANDIDATE_B_MODULE,
  CANDIDATE_B_MODULE_ID,
  CANDIDATE_B_MODULE_ORDER,
  CANDIDATE_B_START_SEED,
  candidateBRejection,
  createCandidateBPipeline,
  deriveCandidateBCue,
  replayCandidateB,
  stepCandidateB,
  type CandidateBCue,
  type CandidateBContext,
} from '../../src/systems/candidate-b/index.js';
import { describeOutcome } from '../../src/presentation/cues.js';
import { readCandidateBFixture } from '../fixtures/candidate-b.js';

/** The three in-set Candidate B actions. */
const RESOLVE: Action = { kind: 'resolve', target: null, value: null };
const RESET: Action = { kind: 'reset', target: null, value: null };
const NOOP: Action = { kind: 'noop', target: null, value: null };

/** One recorded tick of the fixture trace: pre-state, post-state and outcome. */
interface TickRecord {
  prev: WorldState;
  next: WorldState;
  outcome: StepOutcome;
}

/** Build a resolved state (tick 1, phase 'resolved') from the starting state. */
function resolvedState(seed: number): WorldState {
  const result = stepCandidateB(
    createInitialState(seed),
    RESOLVE,
    createContext(seed),
    createCandidateBPipeline(),
  );
  return result.state;
}

/**
 * Step the fixture trace through `stepCandidateB` exactly as the replay route
 * does, returning one record per tick.
 */
function stepFixtureTrace(fixture: ReplayFixture, pipeline: Pipeline): TickRecord[] {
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
    const result = stepCandidateB(state, action, ctx, pipeline);
    records.push({ prev: state, next: result.state, outcome: result.outcome });
    state = result.state;
    ctx = advance(ctx);
  }

  return records;
}

describe('candidate-b: action transitions (U-1..U-3)', () => {
  it('U-1: resolve on an active attempt sets phase resolved and advances the tick', () => {
    // Arrange
    const state = createInitialState(7);
    const snapshot = structuredClone(state);
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const result = stepCandidateB(state, RESOLVE, ctx, pipeline);

    // Assert
    expect(result.state.phase).toBe('resolved');
    expect(result.state.tick).toBe(1);
    expect(result.outcome.rejected).toBeNull();
    expect(result.outcome.phase).toBe('resolved');
    expect(result.outcome.tick).toBe(1);
    expect(state).toEqual(snapshot);
  });

  it('U-2: reset on a resolved attempt returns the starting condition', () => {
    // Arrange
    const state = resolvedState(7);
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const result = stepCandidateB(state, RESET, ctx, pipeline);

    // Assert
    expect(result.state).toEqual(createInitialState(7));
    expect(result.state.seed).toBe(CANDIDATE_B_START_SEED);
    expect(result.outcome.rejected).toBeNull();
    expect(result.outcome.tick).toBe(0);
    expect(result.outcome.phase).toBe('active');
  });

  it('U-3: noop on an active attempt advances the tick and changes nothing else', () => {
    // Arrange
    const state = createInitialState(7);
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const result = stepCandidateB(state, NOOP, ctx, pipeline);

    // Assert
    expect(result.state.tick).toBe(1);
    expect(result.state.phase).toBe('active');
    expect(result.state.counters).toEqual({});
    expect(result.state.flags).toEqual({});
    expect(result.state.entities).toEqual({});
    expect(result.outcome.rejected).toBeNull();
  });
});

describe('candidate-b: repeated input (U-4..U-6)', () => {
  it('U-4: repeated resolve on consecutive ticks is rejected as attempt-resolved and leaves the state unchanged', () => {
    // Arrange
    const state = resolvedState(7);
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const result = stepCandidateB(state, RESOLVE, ctx, pipeline);

    // Assert
    expect(result.outcome.rejected).toBe('attempt-resolved');
    expect(result.state).toBe(state);
    expect(result.outcome.tick).toBe(1);
    expect(result.outcome.phase).toBe('resolved');
    expect(candidateBRejection(state, RESOLVE)).toBe('attempt-resolved');
  });

  it('U-5: repeated reset on consecutive ticks is rejected as reset-while-active', () => {
    // Arrange
    const resolved = resolvedState(7);
    const state = stepCandidateB(resolved, RESET, createContext(7), createCandidateBPipeline()).state;
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const result = stepCandidateB(state, RESET, ctx, pipeline);

    // Assert
    expect(result.outcome.rejected).toBe('reset-while-active');
    expect(result.state).toBe(state);
    expect(result.outcome.tick).toBe(0);
    expect(candidateBRejection(state, RESET)).toBe('reset-while-active');
  });

  it('U-6: repeated noop on consecutive ticks advances the tick each time', () => {
    // Arrange
    const state = createInitialState(7);
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const first = stepCandidateB(state, NOOP, ctx, pipeline);
    const second = stepCandidateB(first.state, NOOP, ctx, pipeline);

    // Assert
    expect(first.state.tick).toBe(1);
    expect(second.state.tick).toBe(2);
    expect(first.outcome.rejected).toBeNull();
    expect(second.outcome.rejected).toBeNull();
  });

  it('candidateBRejection returns null for a null action and for allowed in-set actions', () => {
    // Arrange
    const active = createInitialState(7);
    const resolved = resolvedState(7);

    // Act + Assert
    expect(candidateBRejection(active, null)).toBeNull();
    expect(candidateBRejection(active, RESOLVE)).toBeNull();
    expect(candidateBRejection(resolved, RESET)).toBeNull();
  });
});

describe('candidate-b: edge values (U-7..U-8)', () => {
  it('U-7: edge values on the value field are ignored by the lifecycle transitions and produce finite numbers', () => {
    // Arrange
    const values: readonly (number | null)[] = [0, Number.MAX_SAFE_INTEGER, -1, null];
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act + Assert
    for (const value of values) {
      const state = createInitialState(7);
      const result = stepCandidateB(state, { kind: 'resolve', target: null, value }, ctx, pipeline);

      expect(result.state.phase).toBe('resolved');
      expect(result.state.tick).toBe(1);
      expect(Number.isFinite(result.state.tick)).toBe(true);
      expect(Number.isFinite(result.state.seed)).toBe(true);
      expect(result.state.counters).toEqual({});
    }
  });

  it('U-8: edge seeds are preserved by reset without non-finite numbers', () => {
    // Arrange
    const seeds = [0, -5, Number.MAX_SAFE_INTEGER];
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act + Assert
    for (const seed of seeds) {
      const resolved = resolvedState(seed);
      const result = stepCandidateB(resolved, RESET, ctx, pipeline);

      expect(result.state.seed).toBe(seed);
      expect(result.state.tick).toBe(0);
      expect(Number.isFinite(result.state.seed)).toBe(true);
      expect(result.state.phase).toBe('active');
    }
  });
});

describe('candidate-b: out-of-set action rejection (U-9..U-10)', () => {
  it("U-9: an action outside candidate B's action set is rejected as unknown-action and leaves the state unchanged", () => {
    // Arrange
    const state = createInitialState(7);
    const snapshot = structuredClone(state);
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const result = stepCandidateB(state, { kind: 'increment', target: null, value: 1 }, ctx, pipeline);

    // Assert
    expect(CANDIDATE_B_ACTION_KINDS).not.toContain('increment');
    expect(result.outcome.rejected).toBe('unknown-action');
    expect(result.state).toBe(state);
    expect(state).toEqual(snapshot);
    expect(result.outcome.tick).toBe(0);
    expect(result.outcome.phase).toBe('active');
  });

  it('U-10: an unknown action kind is rejected as unknown-action', () => {
    // Arrange
    const state = createInitialState(7);
    const ctx = createContext(7);
    const pipeline = createCandidateBPipeline();

    // Act
    const result = stepCandidateB(state, { kind: 'teleport', target: null, value: null }, ctx, pipeline);

    // Assert
    expect(CANDIDATE_B_ACTION_KINDS).not.toContain('teleport');
    expect(result.outcome.rejected).toBe('unknown-action');
    expect(result.state).toBe(state);
  });
});

describe('candidate-b: module removal and identity (U-11..U-12)', () => {
  it("U-11: removing candidate B's module from its pipeline changes the fixture outcome", () => {
    // Arrange
    const fixture = readCandidateBFixture();
    const withPipeline = createCandidateBPipeline();
    const withoutPipeline = createPipeline([]);

    // Act
    const withResult = replayCandidateB(fixture, withPipeline);
    const withoutResult = replayCandidateB(fixture, withoutPipeline);

    // Assert
    expect(fixture.id).toBe(CANDIDATE_B_FIXTURE_ID);
    expect(CANDIDATE_B_FIXTURE_PATH).toBe('discovery/replays/candidate-b-001.json');
    expect(compareOutcomes(fixture.expected, withResult.outcome).equal).toBe(true);
    expect(compareOutcomes(fixture.expected, withoutResult.outcome).equal).toBe(false);
    expect(withoutResult.outcome.phase).toBe('active');
    expect(withoutResult.outcome.tick).toBe(0);
    expect(withoutResult.outcome.tick).not.toBe(fixture.expected.tick);
  });

  it("U-12: candidate B's module declares a stable id and a unique order within its pipeline", () => {
    // Arrange
    const pipeline = createCandidateBPipeline();

    // Act
    const ids = pipeline.modules.map((module: SystemModule) => module.id);
    const orders = pipeline.modules.map((module: SystemModule) => module.order);

    // Assert
    expect(pipeline.modules).toHaveLength(1);
    expect(ids).toEqual([CANDIDATE_B_MODULE_ID]);
    expect(orders).toEqual([CANDIDATE_B_MODULE_ORDER]);
    expect(CANDIDATE_B_MODULE_ID).toBe('candidate-b-lifecycle');
    expect(CANDIDATE_B_MODULE_ORDER).toBe(100);
    expect(new Set(orders).size).toBe(orders.length);
  });
});

describe('candidate-b: module purity (U-13)', () => {
  it("U-13: candidate B's module apply is pure and does not mutate its input state", () => {
    // Arrange
    const state = createInitialState(7);
    const snapshot = structuredClone(state);
    const ctx = createContext(7);
    const actionCtx: CandidateBContext = { ...ctx, pendingAction: RESOLVE };

    // Act
    const next = CANDIDATE_B_MODULE.apply(state, actionCtx);

    // Assert
    expect(state).toEqual(snapshot);
    expect(next).not.toBe(state);
    expect(next.phase).toBe('resolved');
    expect(next.tick).toBe(1);
  });
});

describe('candidate-b: cue derivation (U-14)', () => {
  it("U-14: candidate B's cue derivation matches the brief's predicted cue sequence and describeOutcome", () => {
    // Arrange
    const fixture = readCandidateBFixture();
    const pipeline = createCandidateBPipeline();
    const records = stepFixtureTrace(fixture, pipeline);

    // Act
    const cues: CandidateBCue[] = records.map((record) =>
      deriveCandidateBCue(record.prev, record.outcome),
    );
    const shared = records.map((record) =>
      describeOutcome(record.prev, record.next, record.outcome),
    );

    // Assert
    expect(cues.map((cue) => cue.kind)).toEqual([
      'no-change',
      'phase-changed',
      'phase-changed',
      'no-change',
    ]);
    expect(cues.map((cue) => cue.intensity)).toEqual([0, 1, 1, 0]);
    for (const cue of cues) {
      expect(cue.subject).toBeNull();
      expect(cue.label).toBeNull();
      expect(CANDIDATE_B_CUE_KINDS).toContain(cue.kind);
    }
    expect(cues).toEqual(shared);
  });
});
