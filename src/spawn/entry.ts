/**
 * Spawn engine entry module: the probe-verified property-module shape
 * (`schema`, `starts`, `step(t, dt)`), sampling the player's thing fields into
 * one input snapshot per step and driving one session through `advanceSession`.
 *
 * The module is importable in Node with no engine globals: the module-load
 * `spawn(...)` call is guarded by `typeof spawn === 'function'` and every
 * engine global read (`room`, `me`, `pointer`) is guarded. The per-session
 * store lives on the thing's device-local field (`t.__adapter`), never in a
 * module-level variable, so a save/restart loses nothing.
 *
 * Property name: with `WORLD_RUNTIME_DIR = dist`, this file emits to
 * `<world>/dist/spawn/entry.js`, so the property name is `dist/spawn/entry`
 * (WORKBENCH.md: property name is the file path without `.js`).
 */

import { DEFAULT_SEED, createLogger } from '../core/index.js';
import type { Logger } from '../core/index.js';
import { NEUTRAL_SYSTEM, createPipeline } from '../systems/index.js';
import type { Pipeline } from '../systems/index.js';
import { isRecord } from './session.js';
import {
  advanceSession,
  createSessionStore,
  getOrCreateSession,
  putSession,
  restartRoom,
  restartSession,
  sessionKey,
} from './session.js';
import type { HostIdentity, SessionState, SessionStore } from './session.js';
import type { EngineInputEvent } from './input.js';
import { createScenePort } from './scene.js';
import type { SceneHandle } from './scene.js';

/** Property name of this module in the engine (file path without `.js`). */
export const ADAPTER_PROPERTY_NAME = 'dist/spawn/entry';

/** Property schema exported to the engine. */
export const schema = { active: 'bool' };

/** Property initial values exported to the engine. */
export const starts = { active: false };

/** Generation of the current scene; a handle with another generation is stale. */
const SCENE_GENERATION = 1;

/** Adapter logger (stateless; no per-attempt data). */
const adapterLog: Logger = createLogger('spawn');

/** Fixed, engine-free system pipeline. */
const pipeline: Pipeline = createPipeline([NEUTRAL_SYSTEM]);

/**
 * Device-local scene handle reference, replaced from the thing each step.
 *
 * IMPLEMENTATION DECISION: keep the handle reference in a module-level cell
 * rather than on the thing. Rationale: the scene port is created once at module
 * load and resolves its handle per call; the handle is a device-local scene
 * reference, not per-attempt session state (the session store lives on
 * `t.__adapter`). Alternatives: pass the thing to the port (rejected: the
 * `ScenePort` contract takes only a cue).
 */
let activeSceneHandle: SceneHandle | null = null;

/** Resolve the current scene handle for the scene port. */
function getSceneHandle(): SceneHandle | null {
  return activeSceneHandle;
}

const scenePort = createScenePort(getSceneHandle, adapterLog, SCENE_GENERATION).port;

/** Read a global value without assuming the engine is present. */
function readGlobal(name: string): unknown {
  const globals = globalThis as unknown as Record<string, unknown>;
  return globals[name];
}

/**
 * Read the engine identity fields (`me.name` / `me.guest`).
 *
 * @returns `{ name: 'unknown', guest: false }` when `me` is absent.
 */
export function readHostIdentity(): HostIdentity {
  const me = readGlobal('me');
  if (!isRecord(me)) {
    return { name: 'unknown', guest: false };
  }
  const name = typeof me['name'] === 'string' ? me['name'] : 'unknown';
  const guest = me['guest'] === true;
  return { name, guest };
}

/**
 * Read the current room identity (`room.name`).
 *
 * @returns `''` when `room` is absent or unnamed.
 */
export function readRoomKey(): string {
  const room = readGlobal('room');
  if (!isRecord(room)) {
    return '';
  }
  return typeof room['name'] === 'string' ? room['name'] : '';
}

/** Build the neutral snapshot with every field present. */
function baseEvent(tick: number): EngineInputEvent {
  return {
    tick,
    kind: 'none',
    label: null,
    pressed: null,
    held: null,
    released: null,
    right: null,
    forward: null,
    turn: null,
    tilt: null,
    claimedIdentity: null,
  };
}

/**
 * Sample one input snapshot from the player's thing.
 *
 * @param t The engine thing (validated at runtime).
 * @param nextTick Tick to stamp on the snapshot.
 * @returns A complete `EngineInputEvent`; `kind: 'none'` when nothing is pressed.
 */
export function sampleInputEvent(t: unknown, nextTick: number): EngineInputEvent {
  const base = baseEvent(nextTick);
  if (!isRecord(t)) {
    return base;
  }

  const button = t['button'];
  if (isRecord(button) && button['pressed'] === true) {
    return {
      ...base,
      kind: 'button',
      label: typeof button['label'] === 'string' ? button['label'] : '',
      pressed: true,
      held: button['held'] === true,
      released: false,
    };
  }

  const box = t['__adapterBox'];
  if (isRecord(box)) {
    const press = box['press'];
    if (isRecord(press) && press['pressed'] === true) {
      return { ...base, kind: 'box-press', label: 'increment', pressed: true };
    }
  }

  const stick = t['stick'];
  if (isRecord(stick)) {
    const forward = stick['forward'];
    if (typeof forward === 'number' && Number.isFinite(forward)) {
      const right = stick['right'];
      return {
        ...base,
        kind: 'stick',
        forward,
        right: typeof right === 'number' && Number.isFinite(right) ? right : 0,
      };
    }
  }

  const aim = t['aim'];
  if (isRecord(aim)) {
    const turn = aim['turn'];
    const tilt = aim['tilt'];
    if (typeof turn === 'number' || typeof tilt === 'number') {
      return {
        ...base,
        kind: 'aim',
        turn: typeof turn === 'number' && Number.isFinite(turn) ? turn : null,
        tilt: typeof tilt === 'number' && Number.isFinite(tilt) ? tilt : null,
      };
    }
  }

  const pointer = readGlobal('pointer');
  if (isRecord(pointer) && pointer['down'] === true) {
    return { ...base, kind: 'pointer', pressed: true };
  }

  return base;
}

/** Narrow an unknown value to a `SessionStore` shape. */
function isSessionStore(value: unknown): value is SessionStore {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['roomKey'] === 'string' &&
    typeof value['attemptId'] === 'number' &&
    isRecord(value['sessions'])
  );
}

/** Narrow an unknown value to a `SceneHandle` shape. */
function isSceneHandle(value: unknown): value is SceneHandle {
  if (!isRecord(value)) {
    return false;
  }
  return typeof value['generation'] === 'number' && typeof value['apply'] === 'function';
}

/** Read a session from a store, or `undefined` when the key is absent. */
function readSession(store: SessionStore, key: string): SessionState | undefined {
  return store.sessions[key];
}

/**
 * Run one engine step: sample the player's thing, advance one session by one
 * logical core tick and write the updated store back to `t.__adapter`.
 *
 * @param t The engine thing (validated at runtime).
 * @param dt Engine step duration in seconds (diagnostic only; never used to
 *   compute a tick count).
 */
export function step(t: unknown, dt: unknown): void {
  if (!isRecord(t)) {
    return;
  }

  const observedDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;

  const candidateHandle = t['__adapterScene'];
  if (isSceneHandle(candidateHandle)) {
    activeSceneHandle = candidateHandle;
  }

  const roomKey = readRoomKey();
  const identity = readHostIdentity();

  const stored = t['__adapter'];
  let store: SessionStore = isSessionStore(stored) ? stored : createSessionStore(roomKey);

  if (store.roomKey !== roomKey) {
    store = restartRoom(store, roomKey);
  }

  const key = sessionKey(identity);
  const lookup = getOrCreateSession(store, key, DEFAULT_SEED, identity);
  store = lookup.store;
  let session = lookup.session;

  if (
    session.hostIdentity.name !== identity.name ||
    session.hostIdentity.guest !== identity.guest
  ) {
    store = restartSession(store, key, DEFAULT_SEED, identity);
    const restarted = readSession(store, key);
    if (restarted === undefined) {
      return;
    }
    session = restarted;
  }

  const event = sampleInputEvent(t, session.lastEventTick + 1);
  const result = advanceSession(session, event, { pipeline, scenePort, log: adapterLog });
  const nextSession: SessionState = { ...result.session, lastDt: observedDt };
  store = putSession(store, key, nextSession);

  // Device-local field: never sent; replaced on every step.
  t['__adapter'] = store;
}

// Module-load call: create the shared thing, guarded so Node imports cleanly.
const spawnFn = readGlobal('spawn');
if (typeof spawnFn === 'function') {
  const callSpawn = spawnFn as (properties: Record<string, unknown>) => void;
  callSpawn({ [ADAPTER_PROPERTY_NAME]: {} });
}
