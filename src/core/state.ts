/**
 * Plain-data shapes for the deterministic core, the invariant error type and
 * the state validator.
 *
 * Every type here is serializable data: no class instances, no functions and no
 * engine references. `validateState` is the single gate that turns untrusted
 * input into a `WorldState`, throwing `CoreInvariantError` (E-CORE-INVARIANT)
 * when a required field is missing or a number is not finite.
 *
 * This module imports only `./config.js`; the tick field is typed `number` so
 * the documented import graph `rules -> determinism -> state -> config` holds.
 */

import { STATE_SCHEMA_VERSION } from './config.js';

/** Stable identifier of an entity within one attempt. */
export type EntityId = string;

/** Scalar property value carried by an entity; numbers must be finite. */
export type PropValue = number | string | boolean | null;

/** Lifecycle of one attempt; `resolved` ends the attempt and enables reset. */
export type Phase = 'active' | 'resolved';

/** One logical object in the world; `kind` and `props` are chosen by rules. */
export interface EntityState {
  id: EntityId;
  kind: string;
  props: Record<string, PropValue>;
}

/** Complete logical state of one attempt. */
export interface WorldState {
  schemaVersion: number;
  seed: number;
  tick: number;
  phase: Phase;
  entities: Record<EntityId, EntityState>;
  counters: Record<string, number>;
  flags: Record<string, boolean>;
}

/** A single player intention, already translated from raw input. */
export interface Action {
  kind: string;
  target: EntityId | null;
  value: number | null;
}

/** Why a step was rejected; rejection is a value, never an exception. */
export type RejectedReason =
  | 'unknown-action'
  | 'invalid-value'
  | 'attempt-resolved'
  | 'reset-while-active';

/** Normalized, engine-independent summary of an attempt (exactly five fields). */
export interface LogicalOutcome {
  phase: Phase;
  tick: number;
  counters: Record<string, number>;
  flags: Record<string, boolean>;
  entityDigest: string;
}

/** A `LogicalOutcome` plus the rejection reason for this step, or `null`. */
export type StepOutcome = LogicalOutcome & { rejected: RejectedReason | null };

/** Result of one `step` call: the next state and its outcome. */
export interface StepResult {
  state: WorldState;
  outcome: StepOutcome;
}

/**
 * Thrown when an internal invariant is violated (E-CORE-INVARIANT): a
 * non-finite number, a missing required field or a malformed state shape.
 */
export class CoreInvariantError extends Error {
  /** Stable error code for the invariant violation. */
  readonly code = 'E-CORE-INVARIANT';

  /** Short message naming the violated field. */
  readonly detail: string;

  constructor(detail: string) {
    super(detail);
    this.name = 'CoreInvariantError';
    this.detail = detail;
  }
}

/** Narrow an unknown value to a non-null, non-array object record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Throw a `CoreInvariantError` naming the offending field. */
function fail(field: string, reason: string): never {
  throw new CoreInvariantError(`${field}: ${reason}`);
}

/**
 * Validate an untrusted value as a `WorldState`.
 *
 * Returns the same reference narrowed to `WorldState` so callers can preserve
 * object identity for rejected steps.
 *
 * @param state Candidate state value.
 * @returns The validated state (same reference).
 * @throws CoreInvariantError If any required field is missing or malformed.
 */
export function validateState(state: unknown): WorldState {
  if (!isRecord(state)) {
    fail('state', 'must be a non-null object');
  }

  if (state['schemaVersion'] !== STATE_SCHEMA_VERSION) {
    fail('schemaVersion', `must equal ${String(STATE_SCHEMA_VERSION)}`);
  }

  const seed = state['seed'];
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    fail('seed', 'must be a finite number');
  }

  const tick = state['tick'];
  if (typeof tick !== 'number' || !Number.isSafeInteger(tick) || tick < 0) {
    fail('tick', 'must be a non-negative safe integer');
  }

  const phase = state['phase'];
  if (phase !== 'active' && phase !== 'resolved') {
    fail('phase', "must be 'active' or 'resolved'");
  }

  const entities = state['entities'];
  if (!isRecord(entities)) {
    fail('entities', 'must be a non-null object');
  }
  for (const [key, entry] of Object.entries(entities)) {
    if (!isRecord(entry)) {
      fail('entities', `entry '${key}' must be a non-null object`);
    }
    if (entry['id'] !== key) {
      fail('entities', `entry '${key}' must carry a matching id`);
    }
    if (typeof entry['kind'] !== 'string') {
      fail('entities', `entry '${key}' must carry a string kind`);
    }
    const props = entry['props'];
    if (!isRecord(props)) {
      fail('entities', `entry '${key}' must carry a props object`);
    }
    for (const propValue of Object.values(props)) {
      if (typeof propValue === 'number') {
        if (!Number.isFinite(propValue)) {
          fail('entities', `entry '${key}' has a non-finite prop value`);
        }
      } else if (
        typeof propValue !== 'string' &&
        typeof propValue !== 'boolean' &&
        propValue !== null
      ) {
        fail('entities', `entry '${key}' has an unsupported prop value`);
      }
    }
  }

  const counters = state['counters'];
  if (!isRecord(counters)) {
    fail('counters', 'must be a non-null object');
  }
  for (const [key, value] of Object.entries(counters)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('counters', `counter '${key}' must be a finite number`);
    }
  }

  const flags = state['flags'];
  if (!isRecord(flags)) {
    fail('flags', 'must be a non-null object');
  }
  for (const [key, value] of Object.entries(flags)) {
    if (typeof value !== 'boolean') {
      fail('flags', `flag '${key}' must be a boolean`);
    }
  }

  // IMPLEMENTATION DECISION: return the validated reference rather than a copy.
  // Rationale: `step` must return the identical state reference for rejected
  // actions, and callers rely on that identity. Alternatives: rebuild the state
  // (rejected: breaks reference identity and costs an allocation per step).
  return state as unknown as WorldState;
}
