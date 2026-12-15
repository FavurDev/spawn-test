/**
 * Logging seam over the console.
 *
 * `createLogger(scope, options?)` returns a scoped logger with four levels
 * (`debug`, `info`, `warn`, `error`). The wrapper performs level filtering,
 * redacts credential-named fields and guards every emit so a throwing sink can
 * never throw into game code.
 *
 * IMPLEMENTATION DECISION: the seam is self-contained (no third-party import).
 * Rationale: the delivered runtime is copied into a Spawn world folder that has
 * no `node_modules`, so a bare `import ... from 'loglevel'` fails to resolve in
 * the hosted world and the adapter module never loads. Alternatives: vendor
 * loglevel into the world (rejected: adds a third-party file to the allowlisted
 * runtime and duplicates a dependency); keep loglevel and add a bundler
 * (rejected: extra toolchain for one import). The console is the browser/Node
 * standard sink and needs no dependency.
 */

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
 * Emit one line to the console at the matching level.
 *
 * @param level Level name; selects the console method.
 * @param message Message text.
 * @param fields Sanitized fields, or an empty record.
 */
function consoleSink(level: LogLevelName, message: string, fields: Record<string, unknown>): void {
  const method =
    level === 'debug'
      ? console.debug
      : level === 'info'
        ? console.info
        : level === 'warn'
          ? console.warn
          : console.error;
  if (Object.keys(fields).length > 0) {
    method(message, fields);
  } else {
    method(message);
  }
}

/**
 * Create a scoped logger.
 *
 * @param scope Logger name (e.g. `"core"`).
 * @param options Optional level override and custom sink.
 * @returns A logger whose methods never throw.
 */
export function createLogger(scope: string, options?: LoggerOptions): Logger {
  const requestedLevel: LogLevelName = options?.level ?? LOG_LEVEL;
  const sink: LogSink = options?.sink ?? consoleSink;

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
      sink(level, message, safeFields);
    } catch {
      failed = true;
      try {
        console.warn(`[${scope}] log sink failed while emitting '${level}'`);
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
