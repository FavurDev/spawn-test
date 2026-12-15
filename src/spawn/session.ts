/**
 * Spawn adapter session state: per-room/per-player session store, identity
 * derivation, restart clearing and the one-step advance that drives the
 * deterministic core, the system pipeline and the scene port.
 *
 * The store is plain data and is never held in a module-level variable: the
 * entry module keeps it on the engine thing's device-local field (`t.__adapter`)
 * and every update returns a new store object. Per-attempt state is keyed to
 * the room and the player, so two sessions share nothing and a restart clears
 * the attempt.
 *
 * `CoreInvariantError` is contained at this boundary: it is logged at `error`
 * level, the previous `WorldState` reference is retained and the invariant
 * error counter is incremented. Any other error is rethrown.
 */

import {
  CoreInvariantError,
  advance,
  createContext,
  createInitialState,
  step,
} from '../core/index.js';
import type {
  Action,
  DeterministicContext,
  Logger,
  StepOutcome,
  WorldState,
} from '../core/index.js';
import { describeOutcome } from '../presentation/cues.js';
import type { CueModel } from '../presentation/cues.js';
import type { ScenePort } from '../presentation/scene-port.js';
import type { Pipeline } from '../systems/index.js';
import { translateInput } from './input.js';
import type { EngineInputEvent } from './input.js';

/** Host identity read from the engine's `me.name` / `me.guest` fields. */
export interface HostIdentity {
  /** Display name from `me.name`. */
  name: string;

  /** Guest marker from `me.guest`. */
  guest: boolean;
}

/** Per-session counters for events the adapter ignored or contained. */
export interface SessionCounters {
  /** Well-formed or malformed events that did not translate to a recognized snapshot. */
  unrecognized: number;

  /** Duplicate or stale events ignored by the tick guard. */
  duplicate: number;

  /** `CoreInvariantError` failures contained at the adapter boundary. */
  invariantErrors: number;

  /** Core ticks advanced by this session. */
  steps: number;
}

/** Complete per-room/per-player session state. */
export interface SessionState {
  /** Stable per-room/player session key (`sessionKey(identity)`). */
  sessionId: string;

  /** Attempt seed. */
  seed: number;

  /** Attempt counter; bumped on restart. */
  attemptId: number;

  /** Current logical state. */
  state: WorldState;

  /** Seeded rng, logical tick and core logger. */
  ctx: DeterministicContext;

  /** Identity used for shared mutations. */
  hostIdentity: HostIdentity;

  /** Last accepted event tick; the duplicate/stale guard (starts at -1). */
  lastEventTick: number;

  /** Observed engine `dt` in seconds (diagnostic only). */
  lastDt: number;

  /** Ignored/contained event counters. */
  counters: SessionCounters;
}

/** Plain-data store of every session in one room. */
export interface SessionStore {
  /** Observed `room.name`; a change restarts the room. */
  roomKey: string;

  /** Room-level attempt counter. */
  attemptId: number;

  /** Per-player sessions, keyed by `sessionKey`. */
  sessions: Record<string, SessionState>;
}

/** Dependencies injected into `advanceSession`. */
export interface SessionDeps {
  /** Fixed system pipeline applied after the core step. */
  pipeline: Pipeline;

  /** Scene port that receives the derived cue. */
  scenePort: ScenePort;

  /** Adapter logger. */
  log: Logger;
}

/** Outcome of advancing one session by one engine step. */
export interface AdvanceResult {
  /** The next session state (a new object; the argument is never mutated). */
  session: SessionState;

  /** The translated action, or `null` when no action was produced. */
  action: Action | null;

  /** The core step outcome, or `null` when no step ran. */
  outcome: StepOutcome | null;

  /** The derived cue, or `null` when no cue was produced. */
  cue: CueModel | null;

  /** What happened to this event. */
  status: 'stepped' | 'duplicate' | 'unrecognized' | 'invariant-error';
}

/**
 * Narrow an unknown value to a non-null, non-array object record.
 *
 * @param value Candidate value.
 * @returns `true` when `value` is a plain object record.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Build a zeroed counters record. */
function zeroCounters(): SessionCounters {
  return { unrecognized: 0, duplicate: 0, invariantErrors: 0, steps: 0 };
}

/**
 * Compute the identity target for shared mutations.
 *
 * @param identity Host identity.
 * @returns `'guest:<name>'` for a guest, otherwise `'host:<name>'`.
 */
export function hostTargetId(identity: HostIdentity): string {
  if (identity.guest) {
    return `guest:${identity.name}`;
  }
  return `host:${identity.name}`;
}

/**
 * Compute the per-room/player session key.
 *
 * @param identity Host identity.
 * @returns The same value as `hostTargetId(identity)`.
 */
export function sessionKey(identity: HostIdentity): string {
  return hostTargetId(identity);
}

/**
 * Create an empty session store for one room.
 *
 * @param roomKey Observed `room.name`.
 * @returns `{ roomKey, attemptId: 0, sessions: {} }`.
 */
export function createSessionStore(roomKey: string): SessionStore {
  return { roomKey, attemptId: 0, sessions: {} };
}

/**
 * Fetch the session for a key, or create a fresh one when absent.
 *
 * The input store is never mutated; when the session already exists the same
 * store reference is returned.
 *
 * @param store Current store.
 * @param key Session key.
 * @param seed Attempt seed for a fresh session.
 * @param identity Host identity for a fresh session.
 * @returns The (possibly new) store and the session.
 */
export function getOrCreateSession(
  store: SessionStore,
  key: string,
  seed: number,
  identity: HostIdentity,
): { store: SessionStore; session: SessionState } {
  const existing = store.sessions[key];
  if (existing !== undefined) {
    return { store, session: existing };
  }
  const fresh: SessionState = {
    sessionId: key,
    seed,
    attemptId: store.attemptId,
    state: createInitialState(seed),
    ctx: createContext(seed),
    hostIdentity: identity,
    lastEventTick: -1,
    lastDt: 0,
    counters: zeroCounters(),
  };
  const nextStore: SessionStore = {
    roomKey: store.roomKey,
    attemptId: store.attemptId,
    sessions: { ...store.sessions, [key]: fresh },
  };
  return { store: nextStore, session: fresh };
}

/**
 * Store an updated session, returning a new store.
 *
 * @param store Current store (never mutated).
 * @param key Session key.
 * @param session Updated session.
 * @returns A new store with the session replaced.
 */
export function putSession(store: SessionStore, key: string, session: SessionState): SessionStore {
  return {
    roomKey: store.roomKey,
    attemptId: store.attemptId,
    sessions: { ...store.sessions, [key]: session },
  };
}

/**
 * Clear one session's per-attempt state and bump the attempt counter.
 *
 * `sessionId` and `seed` are kept; `state`, `ctx`, `lastEventTick`, `lastDt`
 * and the counters are reset.
 *
 * @param store Current store (never mutated).
 * @param key Session key.
 * @param seed Attempt seed for the cleared session.
 * @param identity Host identity for the cleared session.
 * @returns A new store with the cleared session and bumped attempt id.
 */
export function restartSession(
  store: SessionStore,
  key: string,
  seed: number,
  identity: HostIdentity,
): SessionStore {
  const previous = store.sessions[key];
  const nextAttemptId = previous === undefined ? store.attemptId + 1 : previous.attemptId + 1;
  const cleared: SessionState = {
    sessionId: key,
    seed,
    attemptId: nextAttemptId,
    state: createInitialState(seed),
    ctx: createContext(seed),
    hostIdentity: identity,
    lastEventTick: -1,
    lastDt: 0,
    counters: zeroCounters(),
  };
  return {
    roomKey: store.roomKey,
    attemptId: nextAttemptId,
    sessions: { ...store.sessions, [key]: cleared },
  };
}

/**
 * Clear every session when the observed room changes.
 *
 * When the room key matches and the store is populated, the store is returned
 * unchanged; otherwise a fresh store with a bumped attempt id is returned.
 *
 * @param store Current store.
 * @param roomKey Observed `room.name`.
 * @returns The unchanged store or a fresh store for the new room.
 */
export function restartRoom(store: SessionStore, roomKey: string): SessionStore {
  if (store.roomKey === roomKey && Object.keys(store.sessions).length > 0) {
    return store;
  }
  return { roomKey, attemptId: store.attemptId + 1, sessions: {} };
}

/** Return a copy of a session with the given counter deltas applied. */
function withCounters(
  session: SessionState,
  deltas: Partial<SessionCounters>,
): SessionCounters {
  return {
    unrecognized: session.counters.unrecognized + (deltas.unrecognized ?? 0),
    duplicate: session.counters.duplicate + (deltas.duplicate ?? 0),
    invariantErrors: session.counters.invariantErrors + (deltas.invariantErrors ?? 0),
    steps: session.counters.steps + (deltas.steps ?? 0),
  };
}

/**
 * Apply one sampled event to one session: duplicate/stale guard, translation,
 * core step, pipeline, cue derivation, scene presentation and invariant
 * containment.
 *
 * @param session Current session (never mutated).
 * @param event Sampled engine input snapshot (validated at runtime).
 * @param deps Pipeline, scene port and adapter logger.
 * @returns The next session and what happened to the event.
 * @throws Error Any non-`CoreInvariantError` thrown by the core or pipeline.
 */
export function advanceSession(
  session: SessionState,
  event: EngineInputEvent,
  deps: SessionDeps,
): AdvanceResult {
  const raw: unknown = event;
  if (!isRecord(raw)) {
    return {
      session: { ...session, counters: withCounters(session, { unrecognized: 1 }) },
      action: null,
      outcome: null,
      cue: null,
      status: 'unrecognized',
    };
  }

  const tick = raw['tick'];
  const kind = raw['kind'];
  if (
    typeof tick !== 'number' ||
    !Number.isSafeInteger(tick) ||
    tick < 0 ||
    typeof kind !== 'string'
  ) {
    return {
      session: { ...session, counters: withCounters(session, { unrecognized: 1 }) },
      action: null,
      outcome: null,
      cue: null,
      status: 'unrecognized',
    };
  }

  if (tick <= session.lastEventTick) {
    return {
      session: { ...session, counters: withCounters(session, { duplicate: 1 }) },
      action: null,
      outcome: null,
      cue: null,
      status: 'duplicate',
    };
  }

  const translation = translateInput(event, session);
  if (translation.identityOverridden) {
    deps.log.warn('client-supplied identity ignored; host identity used', {
      sessionId: session.sessionId,
      claimed: raw['claimedIdentity'],
    });
  }

  const nextSession: SessionState = {
    ...session,
    lastEventTick: tick,
    counters: withCounters(session, {
      unrecognized: translation.recognized ? 0 : 1,
      steps: 1,
    }),
  };

  const prevState = session.state;
  let nextState: WorldState;
  let nextCtx: DeterministicContext;
  let stepOutcome: StepOutcome;

  try {
    const stepResult = step(prevState, translation.action, session.ctx);
    nextState = deps.pipeline.applySystems(stepResult.state, session.ctx);
    nextCtx = advance(session.ctx);
    stepOutcome = stepResult.outcome;
  } catch (error: unknown) {
    if (error instanceof CoreInvariantError) {
      deps.log.error('core invariant violated; previous state retained', {
        sessionId: session.sessionId,
        code: error.code,
        detail: error.detail,
      });
      return {
        session: {
          ...nextSession,
          state: prevState,
          counters: withCounters(nextSession, { invariantErrors: 1 }),
        },
        action: translation.action,
        outcome: null,
        cue: null,
        status: 'invariant-error',
      };
    }
    throw error;
  }

  const cue = describeOutcome(prevState, nextState, stepOutcome);
  deps.scenePort.present(cue);

  return {
    session: { ...nextSession, state: nextState, ctx: nextCtx },
    action: translation.action,
    outcome: stepOutcome,
    cue,
    status: translation.recognized ? 'stepped' : 'unrecognized',
  };
}