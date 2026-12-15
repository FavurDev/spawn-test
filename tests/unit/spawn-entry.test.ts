/**
 * Spawn adapter entry suite (Sprint 1, Task 9 repair): the entry module samples
 * the local player's real controls (`walk.move` stick, `walk.jump` button) and
 * shows the session counter in a device-local HUD box.
 *
 * Engine globals (`having`, `me`, `room`, `spawn`) are installed on `globalThis`
 * for each test and removed in `afterEach`, so tests are order-independent and
 * leave no shared state. No timers, randomness, I/O or network are used.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { compareOutcomes, normalize } from '../../src/core/index.js';
import type { LogicalOutcome, WorldState } from '../../src/core/index.js';
import { findPlayerThing, sampleInputEvent, step } from '../../src/spawn/entry.js';
import type { EngineInputEvent } from '../../src/spawn/input.js';
import { sessionKey } from '../../src/spawn/session.js';
import type { SessionStore } from '../../src/spawn/session.js';

/** Engine globals installed for one test. */
interface EngineGlobals {
  having?: unknown;
  me?: unknown;
  room?: unknown;
  spawn?: unknown;
  pointer?: unknown;
}

/** Install the given engine globals on `globalThis`. */
function installGlobals(globals: EngineGlobals): void {
  const target = globalThis as unknown as Record<string, unknown>;
  for (const [name, value] of Object.entries(globals)) {
    target[name] = value;
  }
}

/** Remove every engine global this suite may have installed. */
function clearGlobals(): void {
  const target = globalThis as unknown as Record<string, unknown>;
  Reflect.deleteProperty(target, 'having');
  Reflect.deleteProperty(target, 'me');
  Reflect.deleteProperty(target, 'room');
  Reflect.deleteProperty(target, 'spawn');
  Reflect.deleteProperty(target, 'pointer');
}

/** Build a player thing carrying the world's real control fields. */
function makePlayerThing(overrides: {
  forward?: number;
  right?: number;
  jumpPressed?: boolean;
  slowPressed?: boolean;
}): Record<string, unknown> {
  return {
    player: 'me-1',
    walk: {
      move: { forward: overrides.forward ?? 0, right: overrides.right ?? 0 },
      jump: { pressed: overrides.jumpPressed ?? false, held: false, released: false },
      slow: { pressed: overrides.slowPressed ?? false, held: false, released: false },
    },
  };
}

/** Build a fake HUD box recording the text assigned to it. */
function makeBox(): { text: string } {
  return { text: '' };
}

afterEach(() => {
  clearGlobals();
  vi.restoreAllMocks();
});

/** Read the session state stored on the adapter thing for the given session key. */
function readSessionState(adapterThing: Record<string, unknown>, key: string): WorldState {
  const store = adapterThing['__adapter'] as SessionStore | undefined;
  const session = store?.sessions[key];
  if (session === undefined) {
    throw new Error(`Expected a session for key '${key}'`);
  }
  return session.state;
}

describe('spawn entry: player-thing input sampling', () => {
  it('a rising stick edge on walk.move.forward produces a stick snapshot', () => {
    // Arrange
    const playerThing = makePlayerThing({ forward: 1, right: 0.25 });

    // Act
    const event: EngineInputEvent = sampleInputEvent({}, 0, playerThing, 0);

    // Assert
    expect(event.kind).toBe('stick');
    expect(event.forward).toBe(1);
    expect(event.right).toBe(0.25);
  });

  it('a held stick (previous forward above threshold) produces no input', () => {
    // Arrange
    const playerThing = makePlayerThing({ forward: 1 });

    // Act
    const event = sampleInputEvent({}, 0, playerThing, 1);

    // Assert
    expect(event.kind).toBe('none');
  });

  it('a walk.jump press produces an increment button snapshot', () => {
    // Arrange
    const playerThing = makePlayerThing({ jumpPressed: true });

    // Act
    const event = sampleInputEvent({}, 0, playerThing, 0);

    // Assert
    expect(event.kind).toBe('button');
    expect(event.label).toBe('increment');
    expect(event.pressed).toBe(true);
  });

  it('a walk.slow press alone produces no input', () => {
    // Arrange
    const playerThing = makePlayerThing({ slowPressed: true });

    // Act
    const event = sampleInputEvent({}, 0, playerThing, 0);

    // Assert
    expect(event.kind).toBe('none');
  });
});

describe('spawn entry: finding the local player thing', () => {
  it('findPlayerThing returns the thing whose player matches me', () => {
    // Arrange
    const me = { name: 'alice', guest: false };
    const other = { player: 'other', walk: {} };
    const mine = makePlayerThing({ forward: 0 });
    mine['player'] = me;
    installGlobals({
      me,
      having: () => [other, mine],
    });

    // Act
    const found = findPlayerThing();

    // Assert
    expect(found).toBe(mine);
  });

  it('findPlayerThing returns null when the engine globals are absent', () => {
    // Arrange + Act
    const found = findPlayerThing();

    // Assert
    expect(found).toBeNull();
  });
});

describe('spawn entry: visible HUD box driven by the session counter', () => {
  it('step creates a device-local box and updates its text after a real input', () => {
    // Arrange
    const me = { name: 'alice', guest: false };
    const box = makeBox();
    const playerThing = makePlayerThing({ forward: 1 });
    playerThing['player'] = me;
    installGlobals({
      me,
      room: { name: 'room-1' },
      having: () => [playerThing],
      spawn: () => box,
    });
    const adapterThing: Record<string, unknown> = {};

    // Act
    step(adapterThing, 0.016);

    // Assert
    expect(box.text).toContain('count: 1');
    expect(box.text).toContain('cue: counter-changed');
  });

  it('step without the engine spawn global does not throw and keeps the session', () => {
    // Arrange
    const adapterThing: Record<string, unknown> = {};

    // Act + Assert
    expect(() => {
      step(adapterThing, 0.016);
    }).not.toThrow();
    expect(adapterThing['__adapter']).toBeDefined();
  });
});

describe('spawn entry: hosted having loop path', () => {
  it('step discovers the player thing through having("walk", "player") and samples walk.move.forward into count: 1', () => {
    // Arrange
    const me = { name: 'alice', guest: false };
    const other = makePlayerThing({ forward: 0 });
    other['player'] = 'someone-else';
    const playerThing = makePlayerThing({ forward: 1 });
    playerThing['player'] = me;
    const box = makeBox();
    const havingCalls: string[][] = [];
    installGlobals({
      me,
      room: { name: 'room-1' },
      having: (...names: string[]) => {
        havingCalls.push(names);
        return [other, playerThing];
      },
      spawn: () => box,
    });
    const adapterThing: Record<string, unknown> = {};

    // Act
    step(adapterThing, 0.016);

    // Assert
    expect(havingCalls).toContainEqual(['walk', 'player']);
    expect(box.text).toContain('count: 1');
    expect(readSessionState(adapterThing, sessionKey(me)).counters['count']).toBe(1);
  });

  it('step samples a walk.jump press on the player thing into count: 1', () => {
    // Arrange
    const me = { name: 'alice', guest: false };
    const playerThing = makePlayerThing({ jumpPressed: true });
    playerThing['player'] = me;
    const box = makeBox();
    installGlobals({
      me,
      room: { name: 'room-1' },
      having: () => [playerThing],
      spawn: () => box,
    });
    const adapterThing: Record<string, unknown> = {};

    // Act
    step(adapterThing, 0.016);

    // Assert
    expect(box.text).toContain('count: 1');
    expect(readSessionState(adapterThing, sessionKey(me)).counters['count']).toBe(1);
  });
});

describe('spawn entry: player lookup failure is logged, not swallowed', () => {
  it('step logs a warning and does not throw when the engine globals are absent', () => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const adapterThing: Record<string, unknown> = {};

    // Act + Assert
    expect(() => {
      step(adapterThing, 0.016);
    }).not.toThrow();
    expect(warn).toHaveBeenCalled();
    expect(adapterThing['__adapter']).toBeDefined();
  });

  it('step logs a warning and does not throw when me is present but having is unbound', () => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const me = { name: 'alice', guest: false };
    installGlobals({ me, room: { name: 'room-1' } });
    const adapterThing: Record<string, unknown> = {};

    // Act + Assert
    expect(() => {
      step(adapterThing, 0.016);
    }).not.toThrow();
    expect(warn).toHaveBeenCalled();
    expect(adapterThing['__adapter']).toBeDefined();
  });

  it('step logs a warning when no thing matches me and samples no input', () => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const me = { name: 'alice', guest: false };
    const other = makePlayerThing({ forward: 0 });
    other['player'] = 'someone-else';
    const box = makeBox();
    installGlobals({
      me,
      room: { name: 'room-1' },
      having: () => [other],
      spawn: () => box,
    });
    const adapterThing: Record<string, unknown> = {};

    // Act + Assert
    expect(() => {
      step(adapterThing, 0.016);
    }).not.toThrow();
    expect(warn).toHaveBeenCalled();
    expect(box.text).toContain('count: 0');
  });
});

describe('spawn entry: headless round-trip through the hosted player-thing path', () => {
  const EXPECTED_ROUND_TRIP_OUTCOME: LogicalOutcome = {
    phase: 'active',
    tick: 1,
    counters: { count: 1 },
    flags: {},
    entityDigest: '811c9dc5',
  };

  it('a walk.move.forward rising edge on the player thing matches the round-trip-001 expected outcome', () => {
    // Arrange
    const me = { name: 'player', guest: false };
    const playerThing = makePlayerThing({ forward: 1 });
    playerThing['player'] = me;
    const box = makeBox();
    installGlobals({
      me,
      room: { name: 'room-1' },
      having: () => [playerThing],
      spawn: () => box,
    });
    const adapterThing: Record<string, unknown> = {};

    // Act
    step(adapterThing, 0.016);

    // Assert
    const outcome = normalize(readSessionState(adapterThing, sessionKey(me)));
    expect(compareOutcomes(EXPECTED_ROUND_TRIP_OUTCOME, outcome)).toEqual({ equal: true, diffs: [] });
    expect(box.text).toContain('count: 1');
  });

  it('a walk.jump press on the player thing matches the round-trip-001 expected outcome', () => {
    // Arrange
    const me = { name: 'player', guest: false };
    const playerThing = makePlayerThing({ jumpPressed: true });
    playerThing['player'] = me;
    const box = makeBox();
    installGlobals({
      me,
      room: { name: 'room-1' },
      having: () => [playerThing],
      spawn: () => box,
    });
    const adapterThing: Record<string, unknown> = {};

    // Act
    step(adapterThing, 0.016);

    // Assert
    const outcome = normalize(readSessionState(adapterThing, sessionKey(me)));
    expect(compareOutcomes(EXPECTED_ROUND_TRIP_OUTCOME, outcome)).toEqual({ equal: true, diffs: [] });
    expect(box.text).toContain('count: 1');
  });
});