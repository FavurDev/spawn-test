/**
 * Rule-facing configuration constants for the deterministic core.
 *
 * This module has no imports, no logic and no mutable state: it is the single
 * source of the constants the rules and the logger read. Values that are
 * discovered from the environment (the engine tick cadence) stay `null` until
 * the engine probe records them.
 */

/** Version of the `WorldState` shape; bumped when a fixture would stop replaying. */
export const STATE_SCHEMA_VERSION = 1;

/** Version of the replay fixture format; bumped when a fixture would stop replaying. */
export const REPLAY_SCHEMA_VERSION = 1;

/** Seed used for manual play only; every fixture names its seed explicitly. */
export const DEFAULT_SEED = 1;

/** Maximum number of actions accepted per tick; one keeps traces unambiguous. */
export const MAX_INPUTS_PER_TICK = 1;

/** Engine tick cadence in hertz. TBD-PROBE-1: resolved by the engine probe (Task 6). */
export const TICK_RATE_HZ: number | null = null;

/** Default log level for the runtime; keeps the hosted surface quiet. */
export const LOG_LEVEL = 'warn';
