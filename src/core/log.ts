/**
 * Logging seam over `loglevel`.
 *
 * `createLogger(scope, options?)` returns a scoped logger with four levels
 * (`debug`, `info`, `warn`, `error`). The wrapper performs level filtering,
 * redacts credential-named fields and guards every emit so a throwing sink can
 * never throw into game code.
 *
 * `loglevel` is the only third-party import in `src/core`; no Node API is used.
 */

import log from 'loglevel';

import { LOG_LEVEL } from './config.js';

/** The four log levels exposed by the seam. */
export type LogLevelName = 'debug' | 'info' | 'warn' | 'error';

/** A sink receives the level, the message and the sanitized fields. */
export type LogSink = (
  level: LogLevelName,
  message: string,
  fields: Record<string, unknown>,
) => void;

/** Optional configuration for `createLogger`. */
export interface LoggerOptions {
  level?: LogLevelName;
  sink?: LogSink;
}

/** The scoped logger handed to rules and runtime code. */
export interface Logger {
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

/** Numeric rank per level; higher ranks are more severe. */
const LEVEL_ORDER: Record<LogLevelName, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

/** Field-name fragments whose values are replaced before reaching any sink. */
const CREDENTIAL_FRAGMENTS = ['password', 'secret', 'token', 'authorization', 'apikey'];

/** Replacement value for redacted fields. */
const REDACTED = '[redacted]';

/** The `loglevel` logger type, derived from the installed package API. */
type LogLevelLogger = ReturnType<typeof log.getLogger>;

/**
 * Return a new fields record with credential-named values redacted.
 *
 * The caller's object is never mutated; an absent argument yields an empty
 * record so a custom sink always receives a plain object.
 */
function sanitizeFields(fields: Record<string, unknown> | undefined): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  if (fields === undefined) {
    return safe;
  }
  for (const [key, value] of Object.entries(fields)) {
    const lowerKey = key.toLowerCase();
    const isCredential = CREDENTIAL_FRAGMENTS.some((fragment) => lowerKey.includes(fragment));
    safe[key] = isCredential ? REDACTED : value;
  }
  return safe;
}

/**
 * Create a scoped logger.
 *
 * @param scope Logger name passed to `loglevel` (e.g. `"core"`).
 * @param options Optional level override and custom sink.
 * @returns A logger whose methods never throw.
 */
export function createLogger(scope: string, options?: LoggerOptions): Logger {
  const requestedLevel: LogLevelName = options?.level ?? LOG_LEVEL;
  const sink: LogSink | undefined = options?.sink;

  const baseLogger: LogLevelLogger = log.getLogger(scope);
  // Persistence is disabled so no browser-storage write occurs.
  baseLogger.setLevel(requestedLevel, false);

  // Once a sink fails it is disabled: later emits return without calling it.
  let failed = false;

  const emit = (level: LogLevelName, message: string, fields?: Record<string, unknown>): void => {
    if (failed) {
      return;
    }
    if (LEVEL_ORDER[level] < LEVEL_ORDER[requestedLevel]) {
      return;
    }
    const safeFields = sanitizeFields(fields);
    try {
      if (sink !== undefined) {
        sink(level, message, safeFields);
      } else if (Object.keys(safeFields).length > 0) {
        baseLogger[level](message, safeFields);
      } else {
        baseLogger[level](message);
      }
    } catch {
      failed = true;
      try {
        baseLogger.warn(`[${scope}] log sink failed while emitting '${level}'`);
      } catch {
        // A second failure is swallowed: logging must never throw into game code.
      }
    }
  };

  return {
    debug: (message, fields) => {
      emit('debug', message, fields);
    },
    info: (message, fields) => {
      emit('info', message, fields);
    },
    warn: (message, fields) => {
      emit('warn', message, fields);
    },
    error: (message, fields) => {
      emit('error', message, fields);
    },
  };
}
