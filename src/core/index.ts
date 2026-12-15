/**
 * Public barrel for the deterministic core.
 *
 * Consumers (replay harness, system pipeline, presentation layer, spawn
 * adapter and tests) import the core through this module. `fnv1a32` and
 * `validateContext` are internal helpers and are deliberately not re-exported.
 */

export {
  DEFAULT_SEED,
  LOG_LEVEL,
  MAX_INPUTS_PER_TICK,
  REPLAY_SCHEMA_VERSION,
  STATE_SCHEMA_VERSION,
  TICK_RATE_HZ,
} from './config.js';

export { createLogger } from './log.js';
export type { LogLevelName, LogSink, Logger, LoggerOptions } from './log.js';

export { CoreInvariantError, validateState } from './state.js';
export type {
  Action,
  EntityId,
  EntityState,
  LogicalOutcome,
  Phase,
  PropValue,
  RejectedReason,
  StepOutcome,
  StepResult,
  WorldState,
} from './state.js';

export { advance, createContext, createRng } from './determinism.js';
export type { DeterministicContext, Rng, Tick } from './determinism.js';

export {
  ACTION_KINDS,
  COUNTER_MAX,
  COUNTER_MIN,
  createInitialState,
  normalize,
  step,
} from './rules.js';

export {
  ReplayFormatError,
  compareOutcomes,
  divergedAtTick,
  runReplay,
} from './replay.js';
export type {
  InputEvent,
  InputTrace,
  OutcomeComparison,
  ReplayFixture,
  ReplayResult,
  StartCondition,
} from './replay.js';