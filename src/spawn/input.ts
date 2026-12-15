/**
 * Spawn adapter input translation: map one sampled engine input snapshot plus
 * the session into at most one neutral `Action`.
 *
 * The engine exposes input as property fields on the player's thing (`stick`,
 * `button`, `aim`, plus `pointer` and box `press`), not as event objects
 * (WORKBENCH.md, E-ADAPTER-CONTRACT input authority). The adapter samples those
 * fields into a plain-data `EngineInputEvent` snapshot per step; this module
 * translates that snapshot purely, with no engine reference and no game rule.
 *
 * Recognized snapshots map into the neutral action vocabulary
 * (`noop`/`increment`/`resolve`/`reset`). An unrecognized snapshot returns
 * `null` with `recognized: false` and never throws; the caller counts it.
 * `Action.target` is always derived from the host identity, never from a
 * client-supplied `claimedIdentity`.
 */

import type { Action } from '../core/index.js';
import { hostTargetId, isRecord } from './session.js';
import type { SessionState } from './session.js';

/** Recognized snapshot kinds; any other kind string is unrecognized. */
export type InputKind = 'button' | 'box-press' | 'stick' | 'aim' | 'pointer' | 'none';

/** One sampled engine input snapshot: the fields read from the player's thing at one step. */
export interface EngineInputEvent {
  /** Engine step index; the duplicate/stale key. */
  tick: number;

  /** Snapshot kind; unknown values are unrecognized. */
  kind: string;

  /** Button or box label used by the binding table. */
  label: string | null;

  /** Rising-edge flag from `button.pressed` / `press.pressed`. */
  pressed: boolean | null;

  /** Held flag from `button.held`. */
  held: boolean | null;

  /** Released flag from `button.released`. */
  released: boolean | null;

  /** `stick.right` in [-1, 1]. */
  right: number | null;

  /** `stick.forward` in [-1, 1]. */
  forward: number | null;

  /** `aim.turn` in radians (recognized, no action in Sprint 1). */
  turn: number | null;

  /** `aim.tilt` in radians (recognized, no action in Sprint 1). */
  tilt: number | null;

  /** Client-supplied identity; never used for a shared mutation. */
  claimedIdentity: string | null;
}

/** Result of translating one snapshot. */
export interface TranslationResult {
  /** The translated action, or `null` when the snapshot produces no action. */
  action: Action | null;

  /** Whether the snapshot kind (and label, for buttons) is recognized. */
  recognized: boolean;

  /** Whether a client-supplied identity was ignored in favour of host identity. */
  identityOverridden: boolean;
}

/** Stateless translator contract: one snapshot plus a session to a result. */
export interface InputTranslator {
  /**
   * Translate one snapshot for one session.
   *
   * @param event Sampled engine input snapshot.
   * @param session Session whose host identity is the shared-mutation target.
   * @returns The translation result; never throws.
   */
  translate(event: EngineInputEvent, session: SessionState): TranslationResult;
}

/** Inclusive forward-stick threshold that maps a stick snapshot to `increment`. */
export const STICK_THRESHOLD = 0.5;

/** Fixed binding table from a button/box label to a neutral action kind. */
export const BUTTON_BINDINGS: Readonly<Record<string, 'increment' | 'resolve' | 'reset'>> = {
  increment: 'increment',
  resolve: 'resolve',
  reset: 'reset',
};

/** Build the neutral action for a bound kind, targeting the host identity. */
function boundAction(kind: 'increment' | 'resolve' | 'reset', hostTarget: string): Action {
  if (kind === 'increment') {
    return { kind: 'increment', target: hostTarget, value: 1 };
  }
  if (kind === 'resolve') {
    return { kind: 'resolve', target: hostTarget, value: null };
  }
  return { kind: 'reset', target: hostTarget, value: null };
}

/**
 * Translate one sampled engine input snapshot for one session.
 *
 * Pure: neither argument is mutated and no engine reference is dereferenced.
 * A non-object snapshot, a non-string `kind`, a non-finite `forward` and an
 * unknown `kind`/`label` all return `{ action: null, recognized: false }`.
 * `Action.target` is always `hostTargetId(session.hostIdentity)`.
 *
 * @param event Sampled engine input snapshot (validated at runtime).
 * @param session Session whose host identity is the shared-mutation target.
 * @returns The translation result; never throws.
 */
export function translateInput(event: EngineInputEvent, session: SessionState): TranslationResult {
  const raw: unknown = event;
  if (!isRecord(raw)) {
    return { action: null, recognized: false, identityOverridden: false };
  }
  const kind = raw['kind'];
  if (typeof kind !== 'string') {
    return { action: null, recognized: false, identityOverridden: false };
  }

  const hostTarget = hostTargetId(session.hostIdentity);
  const claimed = raw['claimedIdentity'];
  const identityOverridden =
    typeof claimed === 'string' && claimed.length > 0 && claimed !== session.hostIdentity.name;

  if (kind === 'button' || kind === 'box-press') {
    if (raw['pressed'] !== true) {
      // A held/released snapshot without a rising edge is recognized but produces no action.
      return { action: null, recognized: true, identityOverridden };
    }
    const rawLabel = raw['label'];
    const label = typeof rawLabel === 'string' ? rawLabel : '';
    const binding = BUTTON_BINDINGS[label];
    if (binding === undefined) {
      return { action: null, recognized: false, identityOverridden };
    }
    return { action: boundAction(binding, hostTarget), recognized: true, identityOverridden };
  }

  if (kind === 'stick') {
    const forward = raw['forward'];
    if (typeof forward !== 'number' || !Number.isFinite(forward)) {
      return { action: null, recognized: false, identityOverridden };
    }
    if (forward >= STICK_THRESHOLD) {
      return {
        action: { kind: 'increment', target: hostTarget, value: 1 },
        recognized: true,
        identityOverridden,
      };
    }
    return { action: null, recognized: true, identityOverridden };
  }

  if (kind === 'aim' || kind === 'pointer' || kind === 'none') {
    return { action: null, recognized: true, identityOverridden };
  }

  return { action: null, recognized: false, identityOverridden };
}

/**
 * Build the stateless `InputTranslator` object.
 *
 * @returns A translator whose `translate` delegates to `translateInput`.
 */
export function createInputTranslator(): InputTranslator {
  return {
    translate: (event: EngineInputEvent, session: SessionState): TranslationResult =>
      translateInput(event, session),
  };
}
