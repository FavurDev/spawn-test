/**
 * Replay harness: fixture validation, deterministic replay, normalized outcome
 * comparison and divergence localization.
 *
 * This module sequences the Task 3 core contracts (`createInitialState`, `step`,
 * `normalize`, `createContext`, `advance`) and never implements game rules. It
 * must never read ambient time or randomness, must never import outside
 * `src/core`, and must never mutate a fixture: every result is a fresh value and
 * the returned trace is a defensive copy.
 *
 * A divergence is a value (`ReplayResult.divergedAtTick`), never an exception.
 * The only throw is `ReplayFormatError`, raised by the format gate before any
 * state is created or any step runs.
 */

import { MAX_INPUTS_PER_TICK, REPLAY_SCHEMA_VERSION } from './config.js';
import { advance, createContext } from './determinism.js';
import { createInitialState, normalize, step } from './rules.js';
import type { Action, LogicalOutcome } from './state.js';

// IMPLEMENTATION DECISION: re-export `LogicalOutcome` from `./state.js` rather
// than re-declaring it. Rationale: one definition of the five-field outcome
// shape avoids drift between the core and the harness. Alternatives: a second
// structurally identical interface (rejected: two names for one contract).
export type { LogicalOutcome } from './state.js';

/** Starting condition of a fixture; Sprint 1 carries only the seed. */
export interface StartCondition {
  seed: number;
}

/** One timestamped action: `tick` is the state tick the action is applied at. */
export interface InputEvent {
  tick: number;
  action: Action;
}

/** Ordered input trace; ticks ascend and carry at most one event per tick. */
export type InputTrace = readonly InputEvent[];

/** Complete replay fixture: seed, ordered input trace and expected outcome. */
export interface ReplayFixture {
  id: string;
  schemaVersion: number;
  seed: number;
  start: StartCondition;
  trace: InputTrace;
  expected: LogicalOutcome;
  notes: string;
}

/** Result of replaying a fixture: final outcome, trace copy and divergence tick. */
export interface ReplayResult {
  fixtureId: string;
  outcome: LogicalOutcome;
  trace: InputTrace;
  divergedAtTick: number | null;
}

/** Field-by-field comparison of two normalized outcomes. */
export interface OutcomeComparison {
  equal: boolean;
  diffs: string[];
}

/**
 * Thrown when a fixture is malformed or its `schemaVersion` differs from the
 * runner's (E-REPLAY-FORMAT). Raised before any state is created or stepped.
 */
export class ReplayFormatError extends Error {
  /** Stable error code for a fixture format violation. */
  readonly code = 'E-REPLAY-FORMAT';

  /** Short message naming the offending field. */
  readonly detail: string;

  constructor(detail: string) {
    super(detail);
    this.name = 'ReplayFormatError';
    this.detail = detail;
  }
}

/** Narrow an unknown value to a non-null, non-array object record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Enforce the trace contract before stepping: an array of events, each with a
 * non-negative safe-integer tick, ascending, at most `MAX_INPUTS_PER_TICK` per
 * tick. `event.action` is deliberately not validated: a malformed action is a
 * rejection value produced by `step`, not a format error.
 *
 * @param trace Candidate trace value.
 * @throws ReplayFormatError If the trace is not an array or an event is malformed.
 */
function validateTrace(trace: unknown): void {
  if (!Array.isArray(trace)) {
    throw new ReplayFormatError('trace: must be an array');
  }

  const events: readonly unknown[] = trace;
  let previousTick = -1;
  let eventsAtPreviousTick = 0;

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (!isRecord(event)) {
      throw new ReplayFormatError(`trace[${String(index)}]: must be a non-null object`);
    }
    const tick = event['tick'];
    if (typeof tick !== 'number' || !Number.isSafeInteger(tick) || tick < 0) {
      throw new ReplayFormatError(
        `trace[${String(index)}].tick: must be a non-negative safe integer`,
      );
    }
    if (tick < previousTick) {
      throw new ReplayFormatError('trace: must be sorted by ascending tick');
    }
    if (tick === previousTick) {
      eventsAtPreviousTick += 1;
      if (eventsAtPreviousTick > MAX_INPUTS_PER_TICK) {
        throw new ReplayFormatError(`trace: at most ${String(MAX_INPUTS_PER_TICK)} event per tick`);
      }
    } else {
      previousTick = tick;
      eventsAtPreviousTick = 1;
    }
  }
}

/**
 * Pre-step format gate. Runs before `createInitialState`, `createContext` or
 * any `step` call.
 *
 * IMPLEMENTATION DECISION: `schemaVersion` is checked first so a
 * version-mismatched fixture never reaches any other validation, state creation
 * or stepping. Rationale: the format gate must win over `CoreInvariantError`
 * for a fixture that is both version-mismatched and carries a non-finite seed.
 *
 * @param fixture Candidate fixture value.
 * @throws ReplayFormatError If any required field is missing or malformed.
 */
function validateFixture(fixture: unknown): void {
  if (!isRecord(fixture)) {
    throw new ReplayFormatError('fixture: must be a non-null object');
  }

  if (fixture['schemaVersion'] !== REPLAY_SCHEMA_VERSION) {
    throw new ReplayFormatError(
      `schemaVersion: expected ${String(REPLAY_SCHEMA_VERSION)}, got ${String(fixture['schemaVersion'])}`,
    );
  }

  const id = fixture['id'];
  if (typeof id !== 'string' || id.length === 0) {
    throw new ReplayFormatError('id: must be a non-empty string');
  }

  const seed = fixture['seed'];
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    throw new ReplayFormatError('seed: must be a finite number');
  }

  const start = fixture['start'];
  if (!isRecord(start)) {
    throw new ReplayFormatError('start: must be a non-null object');
  }
  if (start['seed'] !== seed) {
    throw new ReplayFormatError('start.seed: must equal seed');
  }

  const expected = fixture['expected'];
  if (!isRecord(expected)) {
    throw new ReplayFormatError('expected: must be a non-null object');
  }
  const expectedTick = expected['tick'];
  if (typeof expectedTick !== 'number' || !Number.isSafeInteger(expectedTick) || expectedTick < 0) {
    throw new ReplayFormatError('expected.tick: must be a non-negative safe integer');
  }

  validateTrace(fixture['trace']);
}

/** Return a shallow copy of an action, tolerating a non-object value. */
function copyAction(action: Action): Action {
  const raw: unknown = action;
  if (!isRecord(raw)) {
    return action;
  }
  return { kind: action.kind, target: action.target, value: action.value };
}

/**
 * Produce a defensive copy of the trace so `ReplayResult.trace` cannot alias
 * the fixture. A malformed (non-object) action is copied by value rather than
 * dereferenced, so this never throws on a trace `validateTrace` accepted.
 *
 * @param trace Validated trace to copy.
 * @returns A fresh trace whose events and actions are new objects.
 */
function copyTrace(trace: InputTrace): InputTrace {
  const copied: InputEvent[] = [];
  for (const event of trace) {
    copied.push({ tick: event.tick, action: copyAction(event.action) });
  }
  return copied;
}

/** Render a possibly-absent scalar map value for a diff line. */
function renderValue(value: number | boolean | undefined): string {
  return value === undefined ? '<missing>' : String(value);
}

/** Compare two number maps, appending one diff per differing key in sorted order. */
function compareNumberMap(
  label: string,
  expected: Record<string, number>,
  actual: Record<string, number>,
  diffs: string[],
): void {
  const keys = Array.from(new Set([...Object.keys(expected), ...Object.keys(actual)])).sort();
  for (const key of keys) {
    const expectedValue = expected[key];
    const actualValue = actual[key];
    if (expectedValue !== actualValue) {
      diffs.push(
        `${label}.${key}: expected ${renderValue(expectedValue)}, actual ${renderValue(actualValue)}`,
      );
    }
  }
}

/** Compare two boolean maps, appending one diff per differing key in sorted order. */
function compareBooleanMap(
  label: string,
  expected: Record<string, boolean>,
  actual: Record<string, boolean>,
  diffs: string[],
): void {
  const keys = Array.from(new Set([...Object.keys(expected), ...Object.keys(actual)])).sort();
  for (const key of keys) {
    const expectedValue = expected[key];
    const actualValue = actual[key];
    if (expectedValue !== actualValue) {
      diffs.push(
        `${label}.${key}: expected ${renderValue(expectedValue)}, actual ${renderValue(actualValue)}`,
      );
    }
  }
}

/**
 * Compare two normalized outcomes field by field.
 *
 * Each diff names the changed field (`phase`, `tick`, `counters.<key>`,
 * `flags.<key>`, `entityDigest`); a key present on only one side renders as
 * `<missing>`. Key iteration is sorted so `diffs` is deterministic.
 *
 * @param expected Expected outcome (first argument).
 * @param actual Observed outcome (second argument).
 * @returns `{ equal, diffs }` where `equal` is `diffs.length === 0`.
 */
export function compareOutcomes(
  expected: LogicalOutcome,
  actual: LogicalOutcome,
): OutcomeComparison {
  const diffs: string[] = [];

  if (expected.phase !== actual.phase) {
    diffs.push(`phase: expected ${expected.phase}, actual ${actual.phase}`);
  }

  if (expected.tick !== actual.tick) {
    diffs.push(`tick: expected ${String(expected.tick)}, actual ${String(actual.tick)}`);
  }

  compareNumberMap('counters', expected.counters, actual.counters, diffs);
  compareBooleanMap('flags', expected.flags, actual.flags, diffs);

  if (expected.entityDigest !== actual.entityDigest) {
    diffs.push(
      `entityDigest: expected ${expected.entityDigest}, actual ${actual.entityDigest}`,
    );
  }

  return { equal: diffs.length === 0, diffs };
}

/**
 * Localize the first tick at which a replayed run diverges from the fixture's
 * expected outcome.
 *
 * IMPLEMENTATION DECISION (D-4): a fixture stores one final `expected`
 * outcome, so localization works in two steps. If the final outcome equals
 * `expected`, there is no divergence (`null`). Otherwise the first index `i`
 * whose outcome tick differs from `i` names the tick at which tick alignment
 * broke (a rejected step leaves the tick unchanged). If the run stayed aligned,
 * the difference is a value-only difference localized to `expected.tick`.
 * Rationale: honest about the data available without adding a per-tick
 * expectation field to the fixture.
 *
 * @param outcomes Per-tick outcomes, index `i` being the outcome at state tick `i`.
 * @param expected Expected final outcome.
 * @returns First diverging tick, or `null` when the final outcome matches.
 */
export function divergedAtTick(
  outcomes: readonly LogicalOutcome[],
  expected: LogicalOutcome,
): number | null {
  if (outcomes.length === 0) {
    return null;
  }

  const final = outcomes[outcomes.length - 1];
  if (final === undefined) {
    return null;
  }

  if (compareOutcomes(expected, final).equal) {
    return null;
  }

  for (let index = 0; index < outcomes.length; index += 1) {
    const outcome = outcomes[index];
    if (outcome !== undefined && outcome.tick !== index) {
      return outcome.tick;
    }
  }

  return expected.tick;
}

/**
 * Replay a fixture and return its final normalized outcome and divergence tick.
 *
 * The format gate runs before any state is created or any step runs. The
 * fixture is never mutated: state, context and outcomes are fresh values and
 * the returned trace is a defensive copy. A divergence is returned in
 * `divergedAtTick`, never thrown.
 *
 * @param fixture Fixture to replay.
 * @returns `{ fixtureId, outcome, trace, divergedAtTick }`.
 * @throws ReplayFormatError If the fixture fails the format gate.
 * @throws CoreInvariantError If the core's own state invariant is violated.
 */
export function runReplay(fixture: ReplayFixture): ReplayResult {
  validateFixture(fixture);

  let state = createInitialState(fixture.seed);
  let ctx = createContext(fixture.seed);

  const lastEvent = fixture.trace[fixture.trace.length - 1];
  const lastEventTick = lastEvent === undefined ? -1 : lastEvent.tick;
  const stepCount = Math.max(fixture.expected.tick, lastEventTick + 1);

  const outcomes: LogicalOutcome[] = [normalize(state)];
  let cursor = 0;

  for (let t = 0; t < stepCount; t += 1) {
    let action: Action | null = null;
    const event = fixture.trace[cursor];
    if (event !== undefined && event.tick === t) {
      action = event.action;
      cursor += 1;
    }
    const result = step(state, action, ctx);
    state = result.state;
    ctx = advance(ctx);
    outcomes.push(normalize(state));
  }

  const finalOutcome = outcomes[outcomes.length - 1];
  if (finalOutcome === undefined) {
    // Unreachable: outcomes is seeded with the starting outcome.
    throw new ReplayFormatError('outcomes: replay produced no outcome');
  }

  return {
    fixtureId: fixture.id,
    outcome: finalOutcome,
    trace: copyTrace(fixture.trace),
    divergedAtTick: divergedAtTick(outcomes, fixture.expected),
  };
}
