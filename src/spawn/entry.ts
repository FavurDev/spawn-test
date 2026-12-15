/**
 * Spawn engine entry module: the probe-verified property-module shape
 * (`schema`, `starts`, `step(t, dt)`), sampling the local player's real
 * controls (`walk.move` stick, `walk.jump` button) into one input snapshot per
 * step, driving one session through `advanceSession`, and showing the session
 * counter in a device-local HUD box.
 *
 * The module is importable in Node with no engine globals: the module-load
 * `spawn(...)` call is guarded by `typeof spawn === 'function'` and every
 * engine global read (`room`, `me`, `pointer`, `having`) is guarded. The
 * per-session store lives on the thing's device-local field (`t.__adapter`),
 * never in a module-level variable, so a save/restart loses nothing.
 *
 * Property name: with `WORLD_RUNTIME_DIR = dist`, this file emits to
 * `<world>/dist/spawn/entry.js`, so the property name is `dist/spawn/entry`
 * (WORKBENCH.md: property name is the file path without `.js`).
 */

import { DEFAULT_SEED, createLogger } from '../core/index.js';
import type { Logger, WorldState } from '../core/index.js';
import type { CueModel } from '../presentation/cues.js';
import { NEUTRAL_SYSTEM, createPipeline } from '../systems/index.js';
import type { Pipeline } from '../systems/index.js';
import { STICK_THRESHOLD } from './input.js';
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

/**
 * Spawn engine globals.
 *
 * IMPLEMENTATION DECISION: read the engine globals as bare identifiers, not as
 * `globalThis[name]`. Rationale: the Spawn module loader provides `me`, `room`,
 * `spawn`, `having` and `pointer` as module-scope bindings — the world's own
 * `dist/spawn.js` reads `me` and `spawn` as bare identifiers and guards with
 * `typeof spawn === "function"`. A `globalThis` lookup finds nothing in the
 * hosted runtime, so the module-load `spawn(...)` call never ran and the
 * adapter thing was never created. `declare` emits nothing; in Node the same
 * names resolve to `globalThis` properties, so tests can install them.
 * Alternatives: keep `globalThis` lookup (rejected: observed no adapter thing
 * in the hosted window). Every read is guarded with `typeof`, so a missing
 * global never throws.
 *
 * IMPLEMENTATION DECISION: engine values are opaque handles, not plain JS
 * objects. A hosted `spawn play` probe showed `having("dist/spawn/entry")`
 * yields a thing whose `typeof` is `number` (e.g. `8388609`), `me` is a string
 * handle, and `walk.jump.pressed` is `0`/`1`. The engine rewrites property
 * access on those handles (`t.a.field`, `me.name`, `box.text`) but does not
 * rewrite `typeof x === 'object'` or `Array.isArray(...)`. So the adapter must
 * read engine handles through direct property access and truthiness checks,
 * never through `isRecord`/`Array.isArray` guards; those guards stay only for
 * plain JS values the adapter itself stored (the session store, the HUD state).
 * Alternatives: keep `isRecord` guards (rejected: observed `step` returning
 * early in the hosted world, so no HUD and no input sampling).
 */
declare const spawn: (props: Record<string, unknown>) => unknown;
declare const me: unknown;
declare const room: unknown;
declare const having: (...names: string[]) => Iterable<unknown>;
declare const pointer: unknown;

/**
 * Read the engine identity fields (`me.name` / `me.guest`).
 *
 * @returns `{ name: 'unknown', guest: false }` when `me` is absent.
 */
export function readHostIdentity(): HostIdentity {
  if (typeof me === 'undefined' || me === null) {
    return { name: 'unknown', guest: false };
  }
  const identity = me as { name?: unknown; guest?: unknown };
  const name = typeof identity.name === 'string' ? identity.name : 'unknown';
  const guest = identity.guest === true;
  return { name, guest };
}

/**
 * Read the current room identity (`room.name`).
 *
 * @returns `''` when `room` is absent or unnamed.
 */
export function readRoomKey(): string {
  if (typeof room === 'undefined' || room === null) {
    return '';
  }
  const current = room as { name?: unknown };
  return typeof current.name === 'string' ? current.name : '';
}

/** Device-local HUD box handle returned by the engine `spawn({ text, style })`. */
interface HudBox {
  /** Visible text; assigned each step from the session state. */
  text: string;
}

/** Device-local HUD state kept on the adapter thing's `__adapterHud` field. */
interface HudState {
  /** The visible box handle. */
  box: HudBox;

  /** Last logical state shown in the box. */
  lastState: WorldState | null;

  /** Latest cue presented by the scene port, or `null` when none. */
  lastCue: CueModel | null;
}

/** Style of the adapter's device-local HUD box (top right, clear of the panel). */
const HUD_STYLE =
  'position:absolute; right:12px; top:12px; padding:10px 12px; border-radius:10px; ' +
  'background:rgba(0,0,0,.55); font:600 14px sans-serif; color:#f4f0de;';

/**
 * Render the HUD text from the logical state and the latest cue.
 *
 * @param state Last logical state, or `null` before the first step.
 * @param cue Latest presentation cue, or `null` when none was produced.
 * @returns A single-line HUD string showing the counter, phase and cue kind.
 */
function formatHudText(state: WorldState | null, cue: CueModel | null): string {
  const count = state?.counters['count'] ?? 0;
  const phase = state?.phase ?? 'active';
  const cueKind = cue?.kind ?? 'no-change';
  return `Unwritten adapter — count: ${String(count)} · phase: ${phase} · cue: ${cueKind}`;
}

/**
 * Ensure the device-local HUD box exists and the scene handle is assigned.
 *
 * Creates the box once per device through the engine `spawn({ text, style })`
 * global (guarded so Node imports stay side-effect free) and stores it on the
 * thing's device-local `__adapterHud` field. The scene handle records the
 * presented cue; the step renders the box text once the next state is known.
 *
 * @param t The adapter thing (validated at runtime).
 * @returns The HUD state, or `null` when the engine `spawn` global is absent.
 */
function ensureHud(t: Record<string, unknown>): HudState | null {
  const existing = t['__adapterHud'];
  if (existing !== undefined && existing !== null) {
    return existing as unknown as HudState;
  }
  if (typeof spawn !== 'function') {
    return null;
  }
  // The engine returns an opaque box handle (a number in the hosted runtime),
  // so the box is accepted as any non-null value rather than a plain record.
  const box = spawn({ text: '', style: HUD_STYLE });
  if (box === undefined || box === null) {
    return null;
  }
  const hud: HudState = { box: box as HudBox, lastState: null, lastCue: null };
  t['__adapterHud'] = hud;
  activeSceneHandle = {
    generation: SCENE_GENERATION,
    apply: (cue: CueModel): void => {
      // Record the cue; the step renders the box text once the next state is known.
      hud.lastCue = cue;
    },
  };
  return hud;
}

/**
 * Find the local player's thing (the one carrying `walk` and `player`).
 *
 * Uses the engine `having("walk", "player")` loop and matches `thing.player`
 * against the local `me`, the same way the world's `eye.js` finds its player.
 *
 * @returns The player's thing, or `null` when the engine globals are absent.
 */
export function findPlayerThing(): unknown {
  if (typeof me === 'undefined' || me === null) {
    return null;
  }
  // `having(...)` is an engine loop form, not a callable value in the hosted
  // runtime (`typeof having` is `undefined` there). In Node it is either absent
  // (ReferenceError) or installed on globalThis by tests, so the loop is wrapped
  // in try/catch and the engine's own `for (const t of having(...))` shape is used.
  try {
    for (const thing of having('walk', 'player')) {
      if ((thing as { player?: unknown }).player === me) {
        return thing;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Read the player's forward stick value from the player's thing.
 *
 * @param playerThing The player's thing (validated at runtime).
 * @returns The finite `walk.move.forward` value, or `null` when absent.
 */
/** True when an engine handle or field is absent (`undefined` or `null`). */
function isAbsent(value: unknown): boolean {
  return value === undefined || value === null;
}

function readPlayerForward(playerThing: unknown): number | null {
  if (isAbsent(playerThing)) {
    return null;
  }
  // Engine things are opaque handles: read fields by direct property access.
  const walk: unknown = (playerThing as { walk?: unknown }).walk;
  if (isAbsent(walk)) {
    return null;
  }
  const move: unknown = (walk as { move?: unknown }).move;
  if (isAbsent(move)) {
    return null;
  }
  const forward: unknown = (move as { forward?: unknown }).forward;
  return typeof forward === 'number' && Number.isFinite(forward) ? forward : null;
}

/**
 * Sample one snapshot from the player's real controls (`walk.move` stick and
 * `walk.jump` button).
 *
 * A stick push is edge-detected: only a rising edge across `STICK_THRESHOLD`
 * produces an `increment` snapshot, so holding the key yields one action. A
 * jump press produces an `increment` button snapshot. `walk.slow` is a
 * modifier and produces a recognized no-action snapshot.
 *
 * @param playerThing The player's thing (validated at runtime).
 * @param base Neutral snapshot carrying the tick.
 * @param prevForward Previous step's forward value for edge detection.
 * @returns A snapshot, or `null` when the player's thing has no `walk` fields.
 */
function samplePlayerThing(
  playerThing: unknown,
  base: EngineInputEvent,
  prevForward: number,
): EngineInputEvent | null {
  if (playerThing === undefined || playerThing === null) {
    return null;
  }
  // Engine things are opaque handles: read fields by direct property access.
  // Engine button flags are 0/1 numbers in the hosted runtime (and booleans in
  // Node tests), so truthiness is used rather than `=== true`.
  const walk: unknown = (playerThing as { walk?: unknown }).walk;
  if (isAbsent(walk)) {
    return null;
  }
  const walkFields = walk as Record<string, unknown>;

  const jump: unknown = walkFields['jump'];
  if (!isAbsent(jump) && Boolean((jump as { pressed?: unknown }).pressed)) {
    return {
      ...base,
      kind: 'button',
      label: 'increment',
      pressed: true,
      held: Boolean((jump as { held?: unknown }).held),
      released: false,
    };
  }

  const move: unknown = walkFields['move'];
  if (!isAbsent(move)) {
    const moveFields = move as { forward?: unknown; right?: unknown };
    const forward = moveFields.forward;
    if (typeof forward === 'number' && Number.isFinite(forward)) {
      if (forward >= STICK_THRESHOLD && prevForward < STICK_THRESHOLD) {
        const right = moveFields.right;
        return {
          ...base,
          kind: 'stick',
          forward,
          right: typeof right === 'number' && Number.isFinite(right) ? right : 0,
        };
      }
      return base;
    }
  }

  const slow: unknown = walkFields['slow'];
  if (!isAbsent(slow) && Boolean((slow as { pressed?: unknown }).pressed)) {
    return base;
  }

  return null;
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
export function sampleInputEvent(
  t: unknown,
  nextTick: number,
  playerThing?: unknown,
  prevForward?: number,
): EngineInputEvent {
  const base = baseEvent(nextTick);
  if (t === undefined || t === null) {
    return base;
  }
  // Engine things are opaque handles (a number in the hosted runtime), so the
  // adapter reads their fields by direct property access and truthiness, never
  // through `isRecord` (which is only for plain JS values the adapter stored).
  const thing = t as Record<string, unknown>;

  const button: unknown = thing['button'];
  if (!isAbsent(button)) {
    const buttonFields = button as { pressed?: unknown; held?: unknown; label?: unknown };
    if (Boolean(buttonFields.pressed)) {
      return {
        ...base,
        kind: 'button',
        label: typeof buttonFields.label === 'string' ? buttonFields.label : '',
        pressed: true,
        held: Boolean(buttonFields.held),
        released: false,
      };
    }
  }

  const box: unknown = thing['__adapterBox'];
  if (!isAbsent(box)) {
    const press: unknown = (box as { press?: unknown }).press;
    if (!isAbsent(press) && Boolean((press as { pressed?: unknown }).pressed)) {
      return { ...base, kind: 'box-press', label: 'increment', pressed: true };
    }
  }

  const stick: unknown = thing['stick'];
  if (!isAbsent(stick)) {
    const stickFields = stick as { forward?: unknown; right?: unknown };
    const forward = stickFields.forward;
    if (typeof forward === 'number' && Number.isFinite(forward)) {
      const right = stickFields.right;
      return {
        ...base,
        kind: 'stick',
        forward,
        right: typeof right === 'number' && Number.isFinite(right) ? right : 0,
      };
    }
  }

  const aim: unknown = thing['aim'];
  if (!isAbsent(aim)) {
    const aimFields = aim as { turn?: unknown; tilt?: unknown };
    const turn = aimFields.turn;
    const tilt = aimFields.tilt;
    if (typeof turn === 'number' || typeof tilt === 'number') {
      return {
        ...base,
        kind: 'aim',
        turn: typeof turn === 'number' && Number.isFinite(turn) ? turn : null,
        tilt: typeof tilt === 'number' && Number.isFinite(tilt) ? tilt : null,
      };
    }
  }

  const playerEvent = samplePlayerThing(playerThing, base, prevForward ?? 0);
  if (playerEvent !== null) {
    return playerEvent;
  }

  if (typeof pointer !== 'undefined' && pointer !== null) {
    const pointerState = pointer as { down?: unknown };
    if (Boolean(pointerState.down)) {
      return { ...base, kind: 'pointer', pressed: true };
    }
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
  if (t === undefined || t === null) {
    return;
  }
  // The engine passes the thing as an opaque handle (a number in the hosted
  // runtime), so it is used by direct property access rather than `isRecord`.
  const thing = t as Record<string, unknown>;

  const observedDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;

  const candidateHandle = thing['__adapterScene'];
  if (isSceneHandle(candidateHandle)) {
    activeSceneHandle = candidateHandle;
  }

  const hud = ensureHud(thing);

  const roomKey = readRoomKey();
  const identity = readHostIdentity();

  const stored = thing['__adapter'];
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

  const playerThing = findPlayerThing();
  const playerForward = readPlayerForward(playerThing);
  const prevForward = typeof thing['__adapterPrevForward'] === 'number' ? thing['__adapterPrevForward'] : 0;
  const event = sampleInputEvent(thing, session.lastEventTick + 1, playerThing, prevForward);
  if (playerForward !== null) {
    thing['__adapterPrevForward'] = playerForward;
  }

  if (event.kind === 'none') {
    // No real input this step: keep the session as-is and show its current state.
    // IMPLEMENTATION DECISION: a no-input step does not advance the core tick.
    // Rationale: the engine step cadence is variable (no fixed tick rate), so
    // advancing on every frame would make the logical tick depend on frame count
    // and break headless replay equivalence. Alternatives: advance every step
    // (rejected: tick becomes frame-dependent).
    thing['__adapter'] = store;
    if (hud !== null) {
      hud.lastState = session.state;
      hud.lastCue = null;
      hud.box.text = formatHudText(session.state, null);
    }
    return;
  }

  const result = advanceSession(session, event, { pipeline, scenePort, log: adapterLog });
  const nextSession: SessionState = { ...result.session, lastDt: observedDt };
  store = putSession(store, key, nextSession);

  // Device-local field: never sent; replaced on every step.
  thing['__adapter'] = store;

  if (hud !== null) {
    hud.lastState = nextSession.state;
    hud.box.text = formatHudText(nextSession.state, result.cue);
  }
}

// Module-load call: create the shared thing, guarded so Node imports cleanly.
if (typeof spawn === 'function') {
  spawn({ [ADAPTER_PROPERTY_NAME]: {} });
}