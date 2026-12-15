/**
 * Spawn adapter input translation suite (Sprint 1, Task 7): pure translation of
 * one sampled engine input snapshot plus a session into at most one `Action`.
 *
 * All tests are pure and synchronous: no timers, randomness, I/O, network or
 * engine globals. Every snapshot literal supplies all eleven fields because
 * `exactOptionalPropertyTypes` is enabled.
 */

import { describe, expect, it } from 'vitest';

import {
  BUTTON_BINDINGS,
  STICK_THRESHOLD,
  createInputTranslator,
  translateInput,
} from '../../src/spawn/input.js';
import type { EngineInputEvent, InputTranslator, TranslationResult } from '../../src/spawn/input.js';
import { createSessionStore, getOrCreateSession } from '../../src/spawn/session.js';
import type { HostIdentity, SessionState } from '../../src/spawn/session.js';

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

/** Build a fresh session for the given host identity (default: host alice). */
function makeSession(identity: HostIdentity = { name: 'alice', guest: false }): SessionState {
  const store = createSessionStore('room-a');
  const key = identity.guest ? `guest:${identity.name}` : `host:${identity.name}`;
  return getOrCreateSession(store, key, 1, identity).session;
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

describe('spawn input: binding table constants', () => {
  it('STICK_THRESHOLD is 0.5 and BUTTON_BINDINGS maps the three neutral labels', () => {
    // Arrange + Act + Assert
    expect(STICK_THRESHOLD).toBe(0.5);
    expect(BUTTON_BINDINGS['increment']).toBe('increment');
    expect(BUTTON_BINDINGS['resolve']).toBe('resolve');
    expect(BUTTON_BINDINGS['reset']).toBe('reset');
  });
});

describe('spawn input: recognized button and box-press snapshots', () => {
  it('recognized button increment pressed maps to an increment Action', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'button', label: 'increment', pressed: true });

    // Act
    const result: TranslationResult = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(true);
    expect(result.action).toEqual({ kind: 'increment', target: 'host:alice', value: 1 });
  });

  it('recognized button resolve pressed maps to a resolve Action', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'button', label: 'resolve', pressed: true });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(true);
    expect(result.action).toEqual({ kind: 'resolve', target: 'host:alice', value: null });
  });

  it('recognized button reset pressed maps to a reset Action', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'button', label: 'reset', pressed: true });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(true);
    expect(result.action).toEqual({ kind: 'reset', target: 'host:alice', value: null });
  });

  it('box-press increment pressed maps to an increment Action', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'box-press', label: 'increment', pressed: true });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(true);
    expect(result.action).toEqual({ kind: 'increment', target: 'host:alice', value: 1 });
  });

  it('pressed false on a recognized label is recognized but produces no Action', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'button', label: 'increment', pressed: false });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(true);
    expect(result.action).toBeNull();
  });
});

describe('spawn input: stick snapshots', () => {
  it('stick forward at the 0.5 threshold maps to an increment Action', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'stick', forward: 0.5 });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(true);
    expect(result.action).toEqual({ kind: 'increment', target: 'host:alice', value: 1 });
  });

  it('stick forward below the threshold is recognized but produces no Action', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'stick', forward: 0.49 });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(true);
    expect(result.action).toBeNull();
  });
});

describe('spawn input: recognized snapshots with no action semantics', () => {
  it('aim, pointer and none snapshots are recognized and produce no Action', () => {
    // Arrange
    const session = makeSession();
    const kinds = ['aim', 'pointer', 'none'];

    // Act + Assert
    for (const kind of kinds) {
      const result = translateInput(makeEvent({ kind }), session);
      expect(result.recognized, `kind '${kind}' must be recognized`).toBe(true);
      expect(result.action, `kind '${kind}' must produce no action`).toBeNull();
    }
  });
});

describe('spawn input: unrecognized snapshots', () => {
  it('an unknown snapshot kind returns null and is unrecognized', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'telemetry' });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(false);
    expect(result.action).toBeNull();
  });

  it('an unknown button label returns null and is unrecognized', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({ kind: 'button', label: 'jump', pressed: true });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.recognized).toBe(false);
    expect(result.action).toBeNull();
  });
});

describe('spawn input: host identity is the only shared-mutation target', () => {
  it('a client-supplied claimedIdentity never reaches Action.target', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({
      kind: 'button',
      label: 'increment',
      pressed: true,
      claimedIdentity: 'mallory',
    });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.identityOverridden).toBe(true);
    expect(result.action?.target).toBe('host:alice');
    expect(result.action?.target).not.toBe('mallory');
  });

  it('a guest host identity targets guest:bob', () => {
    // Arrange
    const session = makeSession({ name: 'bob', guest: true });
    const event = makeEvent({ kind: 'button', label: 'increment', pressed: true });

    // Act
    const result = translateInput(event, session);

    // Assert
    expect(result.action).toEqual({ kind: 'increment', target: 'guest:bob', value: 1 });
  });
});

describe('spawn input: purity and translator factory', () => {
  it('translateInput is pure: equal inputs give equal results and neither argument is mutated', () => {
    // Arrange
    const session = makeSession();
    const event = makeEvent({
      kind: 'button',
      label: 'increment',
      pressed: true,
      claimedIdentity: 'mallory',
    });
    const eventBefore = structuredClone(event);
    const sessionBefore = snapshotSession(session);

    // Act
    const first = translateInput(event, session);
    const second = translateInput(event, session);

    // Assert
    expect(second).toEqual(first);
    expect(event).toEqual(eventBefore);
    expect(snapshotSession(session)).toEqual(sessionBefore);
  });

  it('createInputTranslator returns a stateless translator that delegates to translateInput', () => {
    // Arrange
    const translator: InputTranslator = createInputTranslator();
    const session = makeSession();
    const event = makeEvent({ kind: 'button', label: 'resolve', pressed: true });

    // Act
    const viaTranslator = translator.translate(event, session);
    const direct = translateInput(event, session);

    // Assert
    expect(viaTranslator).toEqual(direct);
  });
});
