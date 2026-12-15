/**
 * Ordered system pipeline: the explicit, fixed-order list of `SystemModule`
 * transitions that runs above the deterministic core.
 *
 * The pipeline is an explicit ordered list, not a plugin framework (ADR-007):
 * `createPipeline` validates that every module declares a unique `order`,
 * stores an ascending-order copy of the modules and exposes `applySystems`,
 * which applies each module in turn and returns a new state. A module that
 * throws aborts the tick: the failing module id is logged once at warn level
 * through `ctx.log` and the original pre-tick state reference is returned.
 *
 * This module imports only types from the core barrel plus the selected
 * candidate's system module (`./candidate-a/system.js`); it reads no ambient
 * time, randomness or scheduling (ESLint BLOCK 4 applies to `src/systems/**`).
 */

import type { DeterministicContext, WorldState } from '../core/index.js';
import { candidateASystem } from './candidate-a/system.js';

/**
 * Thrown when two modules in one pipeline declare the same `order` value
 * (E-PIPELINE-ORDER).
 */
export class PipelineOrderError extends Error {
  /** Stable error code for the duplicate-order violation. */
  readonly code = 'E-PIPELINE-ORDER';

  /** Short message naming the duplicated order value. */
  readonly detail: string;

  /**
   * @param detail Short message naming the duplicated order value.
   */
  constructor(detail: string) {
    super(detail);
    this.name = 'PipelineOrderError';
    this.detail = detail;
  }
}

/** One ordered, pure state transition in the pipeline. */
export interface SystemModule {
  /** Stable component id, reported in the failure log. */
  id: string;

  /** Explicit update order; unique within one pipeline. */
  order: number;

  /**
   * Apply this module's transition.
   *
   * @param state Current state; must not be mutated.
   * @param ctx Deterministic context (seeded rng, logical tick, logger).
   * @returns The next state (a new object, or the same reference if unchanged).
   */
  apply(state: WorldState, ctx: DeterministicContext): WorldState;
}

/** A constructed pipeline: a fixed ascending-order module list plus its runner. */
export interface Pipeline {
  /** The ascending-order copy of the modules fixed at construction. */
  readonly modules: readonly SystemModule[];

  /**
   * Apply every module in ascending `order`.
   *
   * @param state Pre-tick state; never mutated.
   * @param ctx Deterministic context passed unchanged to every module.
   * @returns The final state, or the original pre-tick state reference when a
   *   module throws (the tick is aborted).
   */
  applySystems(state: WorldState, ctx: DeterministicContext): WorldState;
}

/**
 * Validate and freeze an ordered module list into a `Pipeline`.
 *
 * Modules are sorted ascending by `order` into a new array; the caller's array
 * is never mutated or retained. Duplicate `order` values are rejected with a
 * `PipelineOrderError` naming the first duplicate in the caller's input order.
 *
 * @param modules Modules to include, in any order.
 * @returns A pipeline whose `modules` are sorted ascending by `order`.
 * @throws PipelineOrderError If two modules share an `order` value.
 */
export function createPipeline(modules: readonly SystemModule[]): Pipeline {
  const seenOrders = new Set<number>();
  for (const module of modules) {
    if (seenOrders.has(module.order)) {
      throw new PipelineOrderError(`order: duplicate order ${String(module.order)}`);
    }
    seenOrders.add(module.order);
  }

  // IMPLEMENTATION DECISION: copy then sort rather than sorting the caller's
  // array. Rationale: the pipeline owns its module list and the caller's array
  // must stay untouched. Alternatives: sort in place (rejected: mutates input).
  const sorted = [...modules].sort((left, right) => left.order - right.order);

  const applySystems = (state: WorldState, ctx: DeterministicContext): WorldState => {
    if (sorted.length === 0) {
      return state;
    }

    // Keep the original pre-tick reference so a failure can return it verbatim.
    const preTickState = state;
    let current = state;

    for (const module of sorted) {
      let next: WorldState;
      try {
        next = module.apply(current, ctx);
      } catch (error: unknown) {
        // IMPLEMENTATION DECISION: the pipeline logs the failing module id and
        // returns the pre-tick state instead of rethrowing. Rationale: AC-4
        // requires the pipeline itself to return the pre-tick state, and the
        // pipeline is the only component that knows the failing module id.
        // Alternatives: rethrow to the adapter (rejected: loses the pre-tick
        // state contract and the module id).
        ctx.log.warn(`system '${module.id}' threw; tick aborted`, {
          moduleId: module.id,
          error: String(error),
        });
        return preTickState;
      }
      current = next;
    }

    return current;
  };

  return { modules: sorted, applySystems };
}

/**
 * Build-time selection constant naming the candidate chosen by the locked
 * blind ruling (ruling preference label B; revealed key maps label B to
 * `candidate-a`).
 *
 * IMPLEMENTATION DECISION: the selection is a build-time constant, not a
 * runtime toggle (ADR-008). Rationale: the active pipeline must be fixed at
 * module evaluation with no parameter, environment read or play-surface
 * switch. Alternatives: a factory or environment lookup (rejected: would
 * expose a runtime switch between candidates).
 */
export const ACTIVE_CANDIDATE_ID = 'candidate-a' as const;

/**
 * The active ordered pipeline: the selected candidate's single module set.
 *
 * Built once at module evaluation from `candidateASystem` (id `candidate-a`,
 * order 100). The losing candidate's module is deliberately absent from this
 * pipeline while its module set, fixture and review record remain in the
 * repository. `NEUTRAL_SYSTEM` is not part of the active pipeline.
 */
export const ACTIVE_PIPELINE: Pipeline = createPipeline([candidateASystem]);

/**
 * Design-neutral module: a pure transition that returns a new `WorldState`
 * object with fresh shallow copies of the maps and identical logical values.
 *
 * It encodes no genre, setting, camera, rule list or title (ADR-010) and reads
 * nothing from `ctx`, so it can sit in any pipeline without altering outcomes.
 */
export const NEUTRAL_SYSTEM: SystemModule = {
  id: 'neutral',
  order: 0,
  apply: (state: WorldState): WorldState => ({
    schemaVersion: state.schemaVersion,
    seed: state.seed,
    tick: state.tick,
    phase: state.phase,
    entities: { ...state.entities },
    counters: { ...state.counters },
    flags: { ...state.flags },
  }),
};
