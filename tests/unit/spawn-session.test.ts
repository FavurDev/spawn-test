/**
 * Spawn adapter session suite (Sprint 1, Task 7): session store construction,
 * per-session isolation, restart clearing, duplicate/stale rejection, malformed
 * and unrecognized event counting, and `CoreInvariantError` containment.
 *
 * All tests are pure and synchronous: no timers, randomness, I/O, network or
 * engine globals. The `ScenePort` is a recording test double and the `Logger`
 * is a `createLogger` with a recording sink.
 */

import { describe, expect, it } from 'vitest';

import { CoreInvariantError, createLogger } from '../../src/core/index.js';
import type { LogLevelName, LogSink } from '../../src/core/index.js';
import type { CueModel } from '../../src/presentation/cues.js';
import type { ScenePort } from '../../src/presentation/scene-port.js';
import { NEUTRAL_SYSTEM, createPipeline } from '../../src/systems/index.js';
import type { Pipeline } from '../../src/systems/index.js';
import {
  advanceSession,
  createSessionStore,
  getOrCreateSession,
  hostTargetId,
  putSession,
  restartRoom,
  restartSession,
  sessionKey,
} from '../../src/spawn/session.js';
import type {
  HostIdentity,
  SessionDeps,
  SessionState,
  SessionStore,
} from '../../src/spawn/session.js';
import type { EngineInputEvent } from '../../src/spawn/input.js';

/** One recorded log emission captured by the recording sink. */
interface LogRecord {
  level: LogLevelName;
  message: string;
  fields: Record<string, unknown>;
}

/** A recording logger, a recording ScenePort double and the deps bundle. */
interface Harness {
  deps: SessionDeps;
  records: LogRecord[];
  presented: CueModel[];
}

/** Overrides accepted by `makeEvent`; omitted fields keep the neutral defaults. */
interface EventOverrides {
  tick?: number;
  kind?: string;
  label?: string | null;
  pressed?: boolean | null;
  held?: boolean | null;
  released?: boolean | null;
  right?: number | null;
  forward?: number | null;
  turn?: number | null;
  tilt?: number | null;
  claimedIdentity?: string | null;
}

/** Build a complete synthetic engine input snapshot with explicit overrides. */
function makeEvent(overrides: EventOverrides = {}): EngineInputEvent {
  return {
    tick: overrides.tick ?? 0,
    kind: overrides.kind ?? 'none',
    label: overrides.label ?? null,
    pressed: overrides.pressed ?? null,
    held: overrides.held ?? null,
    released: overrides.released ?? null,
    right: overrides.right ?? null,
    forward: overrides.forward ?? null,
    turn: overrides.turn ?? null,
    tilt: overrides.tilt ?? null,
    claimedIdentity: overrides.claimedIdentity ?? null,
  };
}

/** Build a recognized increment button snapshot at the given tick. */
function incrementAt(tick: number): EngineInputEvent {
  return makeEvent({ tick, kind: 'button', label: 'increment', pressed: true });
}

/** Build a recording logger sink that appends every emission to `records`. */
function recordingSink(records: LogRecord[]): LogSink {
  return (level, message, fields) => {
    records.push({ level, message, fields });
  };
}

/** Build a harness with a recording logger and a recording ScenePort double. */
function makeHarness(pipeline?: Pipeline): Harness {
  const records: LogRecord[] = [];
  const presented: CueModel[] = [];
  const log = createLogger('spawn-test', { level: 'debug', sink: recordingSink(records) });
  const scenePort: ScenePort = {
    present: (cue) => {
      presented.push(cue);
    },
  };
  return {
    deps: { pipeline: pipeline ?? createPipeline([NEUTRAL_SYSTEM]), scenePort, log },
    records,
    presented,
  };
}

/** Build a fresh session for the given host identity (default: host alice). */
function makeSession(identity: HostIdentity = { name: 'alice', guest: false }): SessionState {
  const store = createSessionStore('room-a');
  return getOrCreateSession(store, sessionKey(identity), 1, identity).session;
}

/** Read a session from a store, failing the test when the key is absent. */
function requireSession(store: SessionStore, key: string): SessionState {
  const session = store.sessions[key];
  if (session === undefined) {
    throw new Error(`Expected a session for key '${key}'`);
  }
  return session;
}

/** Deep-copy the plain-data fields of a session so a later compare proves no mutation. */
function snapshotSession(session: SessionState): unknown {
  return structuredClone({
    sessionId: session.sessionId,
    seed: session.seed,
    attemptId: session.attemptId,
    state: session.state,
    hostIdentity: session.hostIdentity,
    lastEventTick: session.lastEventTick,
    lastDt: session.lastDt,
    counters: session.counters,
  });
}

/** Cast an arbitrary value to an EngineInputEvent to exercise malformed input. */
function asEvent(value: unknown): EngineInputEvent {
  return value as EngineInputEvent;
}

describe('spawn session: identity and keys', () => {
  it('hostTargetId and sessionKey prefix host and guest identities', () => {
    // Arrange
    const host: HostIdentity = { name: 'alice', guest: false };
    const guest: HostIdentity = { name: 'bob', guest: true };

    // Act + Assert
    expect(hostTargetId(host)).toBe('host:alice');
    expect(hostTargetId(guest)).toBe('guest:bob');
    expect(sessionKey(host)).toBe('host:alice');
    expect(sessionKey(guest)).toBe('guest:bob');
  });
});

describe('spawn session: store construction and lookup', () => {
  it('createSessionStore yields an empty store for the room', () => {
    // Arrange + Act
    const store = createSessionStore('room-a');

    // Assert
    expect(store).toEqual({ roomKey: 'room-a', attemptId: 0, sessions: {} });
  });

  it('getOrCreateSession creates a fresh session with attempt 0 and zeroed counters', () => {
    // Arrange
    const store = createSessionStore('room-a');
    const identity: HostIdentity = { name: 'alice', guest: false };

    // Act
    const lookup = getOrCreateSession(store, 'host:alice', 1, identity);

    // Assert
    expect(lookup.session.sessionId).toBe('host:alice');
    expect(lookup.session.seed).toBe(1);
    expect(lookup.session.attemptId).toBe(0);
    expect(lookup.session.state.tick).toBe(0);
    expect(lookup.session.state.phase).toBe('active');
    expect(lookup.session.lastEventTick).toBe(-1);
    expect(lookup.session.counters).toEqual({
      unrecognized: 0,
      duplicate: 0,
      invariantErrors: 0,
      steps: 0,
    });
  });

  it('getOrCreateSession twice with the same key returns the same session and does not mutate the store', () => {
    // Arrange
    const store = createSessionStore('room-a');
    const identity: HostIdentity = { name: 'alice', guest: false };
    const sessionsBefore = store.sessions;

    // Act
    const first = getOrCreateSession(store, 'host:alice', 1, identity);
    const second = getOrCreateSession(first.store, 'host:alice', 1, identity);

    // Assert
    expect(second.session).toBe(first.session);
    expect(second.store).toBe(first.store);
    expect(store.sessions).toBe(sessionsBefore);
    expect(store.sessions['host:alice']).toBeUndefined();
  });

  it('putSession returns a new store without mutating the argument', () => {
    // Arrange
    const store = createSessionStore('room-a');
    const identity: HostIdentity = { name: 'alice', guest: false };
    const lookup = getOrCreateSession(store, 'host:alice', 1, identity);
    const updated: SessionState = { ...lookup.session, lastDt: 0.016 };

    // Act
    const next = putSession(lookup.store, 'host:alice', updated);

    // Assert
    expect(next).not.toBe(lookup.store);
    expect(next.sessions['host:alice']).toBe(updated);
    expect(lookup.store.sessions['host:alice']).toBe(lookup.session);
  });
});

describe('spawn session: restart clears per-attempt state', () => {
  it('restartSession clears state, ctx, lastEventTick and counters and bumps attemptId', () => {
    // Arrange
    const harness = makeHarness();
    const identity: HostIdentity = { name: 'alice', guest: false };
    const store = createSessionStore('room-a');
    const lookup = getOrCreateSession(store, 'host:alice', 1, identity);
    const stepped = advanceSession(lookup.session, incrementAt(0), harness.deps);
    const populated = putSession(lookup.store, 'host:alice', stepped.session);

    // Act
    const restarted = restartSession(populated, 'host:alice', 1, identity);
    const cleared = requireSession(restarted, 'host:alice');

    // Assert
    expect(cleared.attemptId).toBe(1);
    expect(cleared.state.tick).toBe(0);
    expect(cleared.ctx.tick).toBe(0);
    expect(cleared.lastEventTick).toBe(-1);
    expect(cleared.lastDt).toBe(0);
    expect(cleared.counters).toEqual({
      unrecognized: 0,
      duplicate: 0,
      invariantErrors: 0,
      steps: 0,
    });
    expect(cleared.sessionId).toBe('host:alice');
    expect(cleared.seed).toBe(1);
  });

  it('restartRoom with a new roomKey clears every session and bumps attemptId', () => {
    // Arrange
    const identity: HostIdentity = { name: 'alice', guest: false };
    const store = createSessionStore('room-a');
    const lookup = getOrCreateSession(store, 'host:alice', 1, identity);

    // Act
    const restarted = restartRoom(lookup.store, 'room-b');

    // Assert
    expect(restarted.roomKey).toBe('room-b');
    expect(restarted.attemptId).toBe(1);
    expect(restarted.sessions).toEqual({});
  });

  it('restartRoom with the same roomKey and a populated store returns the store unchanged', () => {
    // Arrange
    const identity: HostIdentity = { name: 'alice', guest: false };
    const store = createSessionStore('room-a');
    const lookup = getOrCreateSession(store, 'host:alice', 1, identity);

    // Act
    const same = restartRoom(lookup.store, 'room-a');

    // Assert
    expect(same).toBe(lookup.store);
  });
});

describe('spawn session: two sessions share no per-attempt state', () => {
  it('stepping one session leaves the other session untouched', () => {
    // Arrange
    const harness = makeHarness();
    const alice: HostIdentity = { name: 'alice', guest: false };
    const bob: HostIdentity = { name: 'bob', guest: false };
    const store0 = createSessionStore('room-a');
    const aliceLookup = getOrCreateSession(store0, 'host:alice', 1, alice);
    const bobLookup = getOrCreateSession(aliceLookup.store, 'host:bob', 1, bob);
    const bobBefore = snapshotSession(bobLookup.session);

    // Act
    const result = advanceSession(aliceLookup.session, incrementAt(0), harness.deps);
    const storeAfter = putSession(bobLookup.store, 'host:alice', result.session);

    // Assert
    expect(result.session.state.tick).toBe(1);
    expect(requireSession(storeAfter, 'host:bob')).toBe(bobLookup.session);
    expect(snapshotSession(requireSession(storeAfter, 'host:bob'))).toEqual(bobBefore);
  });

  it('two independent stores never share a sessions object reference', () => {
    // Arrange + Act
    const storeA = createSessionStore('room-a');
    const storeB = createSessionStore('room-a');

    // Assert
    expect(storeA.sessions).not.toBe(storeB.sessions);
  });
});

describe('spawn session: duplicate and stale events are ignored', () => {
  it('a duplicate event at the same tick is ignored and counted without a step', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();
    const first = advanceSession(session, incrementAt(0), harness.deps);
    const presentedAfterFirst = harness.presented.length;

    // Act
    const duplicate = advanceSession(first.session, incrementAt(0), harness.deps);

    // Assert
    expect(duplicate.status).toBe('duplicate');
    expect(duplicate.session.counters.duplicate).toBe(1);
    expect(duplicate.session.state).toBe(first.session.state);
    expect(duplicate.outcome).toBeNull();
    expect(harness.presented.length).toBe(presentedAfterFirst);
  });

  it('a stale event older than the last tick is ignored and counted without a step', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();
    const first = advanceSession(session, incrementAt(0), harness.deps);
    const second = advanceSession(first.session, incrementAt(1), harness.deps);

    // Act
    const stale = advanceSession(second.session, incrementAt(0), harness.deps);

    // Assert
    expect(stale.status).toBe('duplicate');
    expect(stale.session.counters.duplicate).toBe(1);
    expect(stale.session.state).toBe(second.session.state);
    expect(stale.outcome).toBeNull();
  });
});

describe('spawn session: malformed and unrecognized events are counted without throwing', () => {
  it('a malformed event is unrecognized, counted and does not step', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();
    const malformed: EngineInputEvent[] = [
      asEvent(null),
      makeEvent({ tick: -1 }),
      makeEvent({ tick: 1.5 }),
      asEvent({ ...makeEvent(), kind: 42 }),
    ];

    // Act + Assert
    for (const event of malformed) {
      const result = advanceSession(session, event, harness.deps);
      expect(result.status).toBe('unrecognized');
      expect(result.session.counters.unrecognized).toBe(1);
      expect(result.session.state).toBe(session.state);
    }
  });

  it('an unrecognized but well-formed event is counted and advances exactly one core tick', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();
    const event = makeEvent({ tick: 0, kind: 'telemetry' });

    // Act
    const result = advanceSession(session, event, harness.deps);

    // Assert
    expect(result.status).toBe('unrecognized');
    expect(result.session.counters.unrecognized).toBe(1);
    expect(result.session.state.tick).toBe(1);
    expect(result.outcome?.tick).toBe(1);
  });
});

describe('spawn session: recognized event steps the core and presents a cue', () => {
  it('a recognized event advances the core by one tick and passes the cue to the ScenePort', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();

    // Act
    const result = advanceSession(session, incrementAt(0), harness.deps);

    // Assert
    expect(result.status).toBe('stepped');
    expect(result.action).toEqual({ kind: 'increment', target: 'host:alice', value: 1 });
    expect(result.outcome?.tick).toBe(1);
    expect(result.cue).not.toBeNull();
    expect(harness.presented).toEqual([result.cue]);
  });
});

describe('spawn session: CoreInvariantError is contained at the adapter boundary', () => {
  it('a CoreInvariantError from the pipeline is logged and the previous state reference is retained', () => {
    // Arrange
    const throwingPipeline: Pipeline = {
      modules: [],
      applySystems: () => {
        throw new CoreInvariantError('tick: bad');
      },
    };
    const harness = makeHarness(throwingPipeline);
    const session = makeSession();

    // Act
    const result = advanceSession(session, incrementAt(0), harness.deps);

    // Assert
    expect(result.status).toBe('invariant-error');
    expect(result.session.state).toBe(session.state);
    expect(result.session.counters.invariantErrors).toBe(1);
    expect(result.outcome).toBeNull();
    const errorRecords = harness.records.filter((record) => record.level === 'error');
    expect(errorRecords).toHaveLength(1);
    expect(errorRecords[0]?.fields['code']).toBe('E-CORE-INVARIANT');
  });

  it('a non-CoreInvariantError thrown by the pipeline is rethrown', () => {
    // Arrange
    const throwingPipeline: Pipeline = {
      modules: [],
      applySystems: () => {
        throw new Error('boom');
      },
    };
    const harness = makeHarness(throwingPipeline);
    const session = makeSession();

    // Act + Assert
    expect(() => advanceSession(session, incrementAt(0), harness.deps)).toThrow('boom');
  });
});
