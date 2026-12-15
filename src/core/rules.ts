/**
 * Pure rule functions: the starting state, the step transition and the
 * normalized logical outcome.
 *
 * Every function is pure over plain data: arguments are never mutated, no
 * module-level mutable state exists and no branch reads ambient time or
 * randomness. Rejection is a value (`StepOutcome.rejected`), never an
 * exception; only a violated state invariant throws `CoreInvariantError`.
 */

import { STATE_SCHEMA_VERSION } from './config.js';
import { fnv1a32, validateContext } from './determinism.js';
import type { DeterministicContext } from './determinism.js';
import { CoreInvariantError, validateState } from './state.js';
import type {
  Action,
  EntityState,
  LogicalOutcome,
  RejectedReason,
  StepOutcome,
  StepResult,
  WorldState,
} from './state.js';

/** The complete, design-neutral action vocabulary for Sprint 1. */
export const ACTION_KINDS = ['noop', 'increment', 'resolve', 'reset'] as const;

/** Lower bound of `counters['count']`; keeps every counter finite. */
export const COUNTER_MIN = -1000000000;

/** Upper bound of `counters['count']`; keeps every counter finite. */
export const COUNTER_MAX = 1000000000;

/** Name of the single counter the neutral `increment` action writes. */
const COUNT_KEY = 'count';

/** Clamp a counter value into [COUNTER_MIN, COUNTER_MAX]. */
function clampCounter(value: number): number {
  if (value < COUNTER_MIN) {
    return COUNTER_MIN;
  }
  if (value > COUNTER_MAX) {
    return COUNTER_MAX;
  }
  return value;
}

/**
 * Compute the order-independent 8-character hex digest of an entity map.
 *
 * Entity ids and prop keys are sorted by default code-unit comparison (never
 * locale-aware), so equivalent entity sets produce the same digest regardless
 * of insertion order.
 */
function entityDigest(entities: Record<string, EntityState>): string {
  const ids = Object.keys(entities).sort();
  const rendered = ids.map((id) => {
    const entry = entities[id];
    if (entry === undefined) {
      return '';
    }
    const propKeys = Object.keys(entry.props).sort();
    const props = propKeys
      .map((key) => `${key}=${JSON.stringify(entry.props[key] ?? null)}`)
      .join(',');
    return `${id}:${entry.kind}{${props}}`;
  });
  const digest = fnv1a32(rendered.join(';'));
  return digest.toString(16).padStart(8, '0');
}

/** Build the step outcome for a state, carrying the rejection reason or null. */
function buildOutcome(state: WorldState, rejected: RejectedReason | null): StepOutcome {
  return {
    phase: state.phase,
    tick: state.tick,
    counters: { ...state.counters },
    flags: { ...state.flags },
    entityDigest: entityDigest(state.entities),
    rejected,
  };
}

/** Return a copy of the state with the tick advanced by one. */
function withNextTick(state: WorldState): WorldState {
  return {
    schemaVersion: state.schemaVersion,
    seed: state.seed,
    tick: state.tick + 1,
    phase: state.phase,
    entities: { ...state.entities },
    counters: { ...state.counters },
    flags: { ...state.flags },
  };
}

/**
 * Create the starting state for an attempt.
 *
 * @param seed Finite attempt seed, stored verbatim on the state.
 * @returns An active state at tick 0 with empty entities, counters and flags.
 * @throws CoreInvariantError If `seed` is not a finite number.
 */
export function createInitialState(seed: number): WorldState {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    throw new CoreInvariantError('seed: must be a finite number');
  }
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    seed,
    tick: 0,
    phase: 'active',
    entities: {},
    counters: {},
    flags: {},
  };
}

/**
 * Normalize a state into the five-field logical outcome.
 *
 * @param state State to summarize; validated first.
 * @returns `{ phase, tick, counters, flags, entityDigest }` with copied maps.
 * @throws CoreInvariantError If the state violates an invariant.
 */
export function normalize(state: WorldState): LogicalOutcome {
  const valid = validateState(state);
  return {
    phase: valid.phase,
    tick: valid.tick,
    counters: { ...valid.counters },
    flags: { ...valid.flags },
    entityDigest: entityDigest(valid.entities),
  };
}

/**
 * Apply one action to a state.
 *
 * A `null` action means "no input this tick" and advances the tick by 1. An
 * unknown or malformed action, an action on a resolved attempt, a reset on an
 * active attempt and a non-finite increment value are all rejected as values:
 * the identical `state` reference is returned with the reason recorded.
 *
 * @param state Current state; validated first and never mutated.
 * @param action Action to apply, or `null` for no input.
 * @param ctx Deterministic context; validated and never mutated.
 * @returns The next state and its outcome.
 * @throws CoreInvariantError If the state or context violates an invariant.
 */
export function step(
  state: WorldState,
  action: Action | null,
  ctx: DeterministicContext,
): StepResult {
  const valid = validateState(state);
  validateContext(ctx);

  if (action === null) {
    const nextState = withNextTick(valid);
    return { state: nextState, outcome: buildOutcome(nextState, null) };
  }

  if (typeof action !== 'object' || typeof action.kind !== 'string') {
    return { state: valid, outcome: buildOutcome(valid, 'unknown-action') };
  }

  const kind = action.kind;
  if (!(ACTION_KINDS as readonly string[]).includes(kind)) {
    return { state: valid, outcome: buildOutcome(valid, 'unknown-action') };
  }

  if (valid.phase === 'resolved' && kind !== 'reset') {
    return { state: valid, outcome: buildOutcome(valid, 'attempt-resolved') };
  }

  if (kind === 'reset') {
    if (valid.phase !== 'resolved') {
      return { state: valid, outcome: buildOutcome(valid, 'reset-while-active') };
    }
    const fresh = createInitialState(valid.seed);
    return { state: fresh, outcome: buildOutcome(fresh, null) };
  }

  switch (kind) {
    case 'noop': {
      const nextState = withNextTick(valid);
      return { state: nextState, outcome: buildOutcome(nextState, null) };
    }
    case 'increment': {
      const rawValue = action.value === null ? 1 : action.value;
      if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
        return { state: valid, outcome: buildOutcome(valid, 'invalid-value') };
      }
      const current = valid.counters[COUNT_KEY] ?? 0;
      const nextCount = clampCounter(current + rawValue);
      const nextState: WorldState = {
        ...withNextTick(valid),
        counters: { ...valid.counters, [COUNT_KEY]: nextCount },
      };
      return { state: nextState, outcome: buildOutcome(nextState, null) };
    }
    case 'resolve': {
      const nextState: WorldState = { ...withNextTick(valid), phase: 'resolved' };
      return { state: nextState, outcome: buildOutcome(nextState, null) };
    }
    default: {
      // Unreachable: the kind was checked against ACTION_KINDS above.
      return { state: valid, outcome: buildOutcome(valid, 'unknown-action') };
    }
  }
}
