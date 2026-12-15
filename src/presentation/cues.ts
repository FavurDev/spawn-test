/**
 * Presentation cue derivation: turn a step's pre-state, post-state and
 * `LogicalOutcome` into one engine-independent `CueModel`.
 *
 * `describeOutcome` is a pure diff: it reads `prev`, `next` and `outcome` and
 * writes to none of them. It imports only types from the core barrel and no
 * engine module, so presentation stays independent of the adapter.
 */

import type { EntityId, EntityState, LogicalOutcome, WorldState } from '../core/index.js';

/** The single shape Presentation Layer hands to a `ScenePort`. */
export interface CueModel {
  /**
   * Structural change category: `'phase-changed' | 'entity-changed' |
   * 'counter-changed' | 'flag-changed' | 'no-change'`.
   */
  kind: string;

  /** Changed entity id (first in code-unit order), or `null` when none changed. */
  subject: EntityId | null;

  /** Finite non-negative strength; changed-item count with a floor of 1. */
  intensity: number;

  /** Presentation text; always `null` in Sprint 1 (ADR-010). */
  label: string | null;
}

/**
 * Return whether two entity states differ: kind differs, prop key sets differ,
 * or any prop value differs by strict equality.
 */
function entityChanged(prev: EntityState, next: EntityState): boolean {
  if (prev.kind !== next.kind) {
    return true;
  }
  const prevKeys = Object.keys(prev.props);
  const nextKeys = Object.keys(next.props);
  if (prevKeys.length !== nextKeys.length) {
    return true;
  }
  for (const key of prevKeys) {
    if (!Object.prototype.hasOwnProperty.call(next.props, key)) {
      return true;
    }
    if (prev.props[key] !== next.props[key]) {
      return true;
    }
  }
  return false;
}

/**
 * Collect the ids of entities that were added, removed or changed between
 * `prev` and `next`, sorted by default code-unit comparison.
 */
function collectChangedEntityIds(prev: WorldState, next: WorldState): EntityId[] {
  const ids = new Set<EntityId>([...Object.keys(prev.entities), ...Object.keys(next.entities)]);
  const changed: EntityId[] = [];
  for (const id of ids) {
    const prevEntity = prev.entities[id];
    const nextEntity = next.entities[id];
    if (prevEntity === undefined || nextEntity === undefined) {
      changed.push(id);
    } else if (entityChanged(prevEntity, nextEntity)) {
      changed.push(id);
    }
  }
  // Plain default sort is code-unit order (never locale-aware), so the chosen
  // subject is deterministic across environments.
  changed.sort();
  return changed;
}

/**
 * Collect the keys present in the union of two numeric records whose values
 * differ (a missing key counts as changed).
 */
function collectChangedNumberKeys(
  prev: Record<string, number>,
  next: Record<string, number>,
): string[] {
  const keys = new Set<string>([...Object.keys(prev), ...Object.keys(next)]);
  const changed: string[] = [];
  for (const key of keys) {
    if (prev[key] !== next[key]) {
      changed.push(key);
    }
  }
  return changed;
}

/**
 * Collect the keys present in the union of two boolean records whose values
 * differ (a missing key counts as changed).
 */
function collectChangedBooleanKeys(
  prev: Record<string, boolean>,
  next: Record<string, boolean>,
): string[] {
  const keys = new Set<string>([...Object.keys(prev), ...Object.keys(next)]);
  const changed: string[] = [];
  for (const key of keys) {
    if (prev[key] !== next[key]) {
      changed.push(key);
    }
  }
  return changed;
}

/**
 * Derive a `CueModel` from the pre-step state, the post-step state and the
 * step's `LogicalOutcome`, without mutating any of them.
 *
 * @param prev State before the step; read only.
 * @param next State after the step; read only.
 * @param outcome The step's normalized outcome; read only.
 * @returns A new `CueModel` naming the changed subject and intensity.
 */
export function describeOutcome(
  prev: WorldState,
  next: WorldState,
  outcome: LogicalOutcome,
): CueModel {
  const changedEntityIds = collectChangedEntityIds(prev, next);
  const changedCounterKeys = collectChangedNumberKeys(prev.counters, next.counters);
  const changedFlagKeys = collectChangedBooleanKeys(prev.flags, next.flags);

  const changedCount =
    changedEntityIds.length + changedCounterKeys.length + changedFlagKeys.length;

  let kind: string;
  if (outcome.phase !== prev.phase) {
    kind = 'phase-changed';
  } else if (changedEntityIds.length > 0) {
    kind = 'entity-changed';
  } else if (changedCounterKeys.length > 0) {
    kind = 'counter-changed';
  } else if (changedFlagKeys.length > 0) {
    kind = 'flag-changed';
  } else {
    kind = 'no-change';
  }

  const subject = changedEntityIds.length > 0 ? (changedEntityIds[0] ?? null) : null;
  const intensity = kind === 'no-change' ? 0 : Math.max(1, changedCount);

  return { kind, subject, intensity, label: null };
}
