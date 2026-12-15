/**
 * Spawn adapter integration suite (Sprint 1, Task 7): the acceptance-criteria
 * suite (selector `suite:tests/integration`). It drives the adapter's pure
 * translation and session functions with synthetic engine input snapshots while
 * no engine is present, and scans `src/spawn` for boundary violations.
 *
 * All tests are pure and synchronous except the entry-module import, which is a
 * dynamic `import()` of the adapter entry module in the Node environment. No
 * timers, randomness, network or engine globals are used.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { CoreInvariantError, createLogger } from '../../src/core/index.js';
import type { LogLevelName, LogSink } from '../../src/core/index.js';
import type { CueModel } from '../../src/presentation/cues.js';
import type { ScenePort } from '../../src/presentation/scene-port.js';
import { NEUTRAL_SYSTEM, createPipeline } from '../../src/systems/index.js';
import type { Pipeline } from '../../src/systems/index.js';
import { translateInput } from '../../src/spawn/input.js';
import type { EngineInputEvent } from '../../src/spawn/input.js';
import {
  advanceSession,
  createSessionStore,
  getOrCreateSession,
  putSession,
  restartSession,
  sessionKey,
} from '../../src/spawn/session.js';
import type { HostIdentity, SessionDeps, SessionState, SessionStore } from '../../src/spawn/session.js';

/** Resolve the src/spawn directory from this test file's location (tests/integration/). */
const SPAWN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'spawn');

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
  const log = createLogger('spawn-adapter-test', { level: 'debug', sink: recordingSink(records) });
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

/** One parsed import statement from a spawn source file. */
interface ImportStatement {
  specifier: string;
  typeOnly: boolean;
}

/** Extract the import statements of a source file (multiline imports included). */
function parseImports(source: string): ImportStatement[] {
  const statements: ImportStatement[] = [];
  const pattern = /^import\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;
  let match = pattern.exec(source);
  while (match !== null) {
    const typeKeyword = match[1];
    const specifier = match[2] ?? '';
    statements.push({ specifier, typeOnly: typeKeyword !== undefined });
    match = pattern.exec(source);
  }
  return statements;
}

/** Read every .ts file under src/spawn, returning its name and raw text. */
function readSpawnSources(): { name: string; text: string }[] {
  const names = readdirSync(SPAWN_DIR)
    .filter((name) => name.endsWith('.ts'))
    .sort();
  return names.map((name) => ({
    name,
    text: readFileSync(join(SPAWN_DIR, name), 'utf8'),
  }));
}

/** Strip block and line comments so the design-commitment scan inspects code, not prose. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('spawn adapter: translation case (AC-1)', () => {
  it('a recognized button snapshot through advanceSession produces the expected Action and advances the core', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();

    // Act
    const result = advanceSession(session, incrementAt(0), harness.deps);

    // Assert
    expect(result.status).toBe('stepped');
    expect(result.action).toEqual({ kind: 'increment', target: 'host:alice', value: 1 });
    expect(result.outcome?.tick).toBe(1);
    expect(result.session.state.tick).toBe(1);
  });
});

describe('spawn adapter: unrecognized-event case (AC-2)', () => {
  it('an unknown snapshot returns null and is counted without throwing', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();
    const event = makeEvent({ tick: 0, kind: 'telemetry' });

    // Act
    const translation = translateInput(event, session);
    const result = advanceSession(session, event, harness.deps);

    // Assert
    expect(translation.action).toBeNull();
    expect(translation.recognized).toBe(false);
    expect(result.status).toBe('unrecognized');
    expect(result.session.counters.unrecognized).toBe(1);
  });
});

describe('spawn adapter: duplicate-event case (AC-3)', () => {
  it('the same tick twice ignores the second event and leaves state and outcome unchanged', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();
    const first = advanceSession(session, incrementAt(0), harness.deps);
    const presentedAfterFirst = harness.presented.length;

    // Act
    const second = advanceSession(first.session, incrementAt(0), harness.deps);

    // Assert
    expect(second.status).toBe('duplicate');
    expect(second.session.counters.duplicate).toBe(1);
    expect(second.session.state).toBe(first.session.state);
    expect(second.outcome).toBeNull();
    expect(harness.presented.length).toBe(presentedAfterFirst);
  });
});

describe('spawn adapter: session-isolation case (AC-4, AC-5)', () => {
  it('restartSession clears SessionState', () => {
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
    expect(cleared.state.tick).toBe(0);
    expect(cleared.ctx.tick).toBe(0);
    expect(cleared.lastEventTick).toBe(-1);
    expect(cleared.counters).toEqual({
      unrecognized: 0,
      duplicate: 0,
      invariantErrors: 0,
      steps: 0,
    });
    expect(cleared.attemptId).toBe(1);
  });

  it('two sessions in one store share no per-attempt state', () => {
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
});

describe('spawn adapter: identity case (AC-6)', () => {
  it('a snapshot carrying claimedIdentity mallory yields host:alice and never mallory', () => {
    // Arrange
    const harness = makeHarness();
    const session = makeSession();
    const event = makeEvent({
      tick: 0,
      kind: 'button',
      label: 'increment',
      pressed: true,
      claimedIdentity: 'mallory',
    });

    // Act
    const result = advanceSession(session, event, harness.deps);

    // Assert
    expect(result.action?.target).toBe('host:alice');
    expect(result.action?.target).not.toBe('mallory');
  });
});

describe('spawn adapter: invariant case (AC-7 boundary behaviour)', () => {
  it('a CoreInvariantError from the pipeline is logged at error and the previous state reference is retained', () => {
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
    const errorRecords = harness.records.filter((record) => record.level === 'error');
    expect(errorRecords).toHaveLength(1);
    expect(errorRecords[0]?.fields['code']).toBe('E-CORE-INVARIANT');
  });
});

describe('spawn adapter: entry-module case (AC-9)', () => {
  it('importing the entry module in Node with no engine globals exports schema, starts and step', async () => {
    // Arrange + Act
    const entry = (await import('../../src/spawn/entry.js')) as Record<string, unknown>;

    // Assert
    expect(entry['schema']).toBeDefined();
    expect(entry['starts']).toBeDefined();
    expect(typeof entry['step']).toBe('function');
  });

  it('calling step with a synthetic thing object does not throw', async () => {
    // Arrange
    const entry = (await import('../../src/spawn/entry.js')) as { step: (t: unknown, dt: unknown) => void };
    const thing: Record<string, unknown> = {};

    // Act + Assert
    expect(() => {
      entry.step(thing, 0.016);
    }).not.toThrow();
  });
});

describe('spawn adapter: boundary-guard case (AC-7, AC-8)', () => {
  it('src/spawn imports no test, discovery or script module', () => {
    // Arrange
    const sources = readSpawnSources();
    expect(sources.length).toBeGreaterThan(0);

    // Act + Assert
    for (const source of sources) {
      const imports = parseImports(source.text);
      for (const statement of imports) {
        const specifier = statement.specifier;
        expect(specifier.includes('tests/'), `${source.name} must not import ${specifier}`).toBe(false);
        expect(specifier.includes('discovery/'), `${source.name} must not import ${specifier}`).toBe(false);
        expect(specifier.includes('scripts/'), `${source.name} must not import ${specifier}`).toBe(false);
      }
    }
  });

  it('src/spawn encodes no game rule beyond the neutral action vocabulary', () => {
    // Arrange
    const sources = readSpawnSources().map((source) => ({
      name: source.name,
      code: stripComments(source.text),
    }));
    expect(sources.length).toBeGreaterThan(0);
    const designTokens = ['genre', 'camera', 'enemy', 'quest', 'dungeon', 'score'];

    // Act + Assert
    for (const source of sources) {
      for (const token of designTokens) {
        const pattern = new RegExp(`\\b${token}\\b`, 'i');
        expect(pattern.test(source.code), `${source.name} must not encode ${token}`).toBe(false);
      }
    }
  });
});
