/**
 * Candidate A's context extension: carries the tick's action alongside the
 * deterministic context so a `SystemModule` (which receives only `state` and
 * `ctx`) can read it, and narrows a plain `DeterministicContext` at runtime.
 */

import type { Action, DeterministicContext } from '../../core/index.js';

/** Deterministic context extended with the action carried for this tick. */
export interface CandidateAContext extends DeterministicContext {
  /** The action the candidate module applies for this tick, or `null` for no input. */
  readonly action: Action | null;
}

/** Narrow an unknown value to a non-null, non-array object record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Narrow a deterministic context to a `CandidateAContext`.
 *
 * A plain `DeterministicContext` without an `action` property is not a
 * candidate step; `action: null` is a valid no-input candidate step.
 *
 * @param ctx Context to narrow.
 * @returns `true` when `ctx` carries a valid `action` property.
 */
export function isCandidateAContext(ctx: DeterministicContext): ctx is CandidateAContext {
  if (!('action' in ctx)) {
    return false;
  }
  const value: unknown = ctx.action;
  if (value === null) {
    return true;
  }
  if (!isRecord(value)) {
    return false;
  }
  return typeof value['kind'] === 'string';
}

/**
 * Build a new context carrying the tick's action.
 *
 * The input context is never mutated; `rng`, `tick` and `log` references are
 * preserved.
 *
 * @param ctx Deterministic context to extend.
 * @param action Action to carry, or `null` for no input this tick.
 * @returns A new `CandidateAContext`.
 */
export function withCandidateAAction(
  ctx: DeterministicContext,
  action: Action | null,
): CandidateAContext {
  return { rng: ctx.rng, tick: ctx.tick, log: ctx.log, action };
}
