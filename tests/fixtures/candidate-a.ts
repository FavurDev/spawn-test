/**
 * Candidate A replay fixture reader (Sprint 2, Task 3).
 *
 * Reads `discovery/replays/candidate-a-001.json` from disk and narrows the
 * parsed JSON to a `ReplayFixture` with structural validation only — no type
 * assertions — so a malformed fixture fails loudly with an `Error` naming the
 * offending field instead of silently producing a half-typed object.
 *
 * `discovery/` is gitignored, so the fixture file exists on disk only after the
 * implementation step writes it; a missing file surfaces as a file-read error.
 * Every call returns a fresh object graph, so tests cannot alias the parsed
 * JSON or each other's fixture.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Action, InputEvent, LogicalOutcome, ReplayFixture } from '../../src/core/index.js';

/**
 * Absolute filesystem path of the recorded Candidate A fixture, resolved from
 * this module's location so it works regardless of the working directory.
 */
export const CANDIDATE_A_FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'discovery',
  'replays',
  'candidate-a-001.json',
);

/** Narrow an unknown value to a non-null, non-array object record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Throw an Error naming the offending fixture field. */
function fail(field: string, reason: string): never {
  throw new Error(`candidate-a fixture: ${field}: ${reason}`);
}

/** Validate a non-empty string field. */
function parseNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    fail(field, 'must be a non-empty string');
  }
  return value;
}

/** Validate a finite number field. */
function parseFiniteNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(field, 'must be a finite number');
  }
  return value;
}

/** Validate a non-negative safe-integer field. */
function parseTick(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    fail(field, 'must be a non-negative safe integer');
  }
  return value;
}

/** Validate and copy a record of finite numbers. */
function parseNumberMap(value: unknown, field: string): Record<string, number> {
  if (!isRecord(value)) {
    fail(field, 'must be a non-null object');
  }
  const result: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'number' || !Number.isFinite(entry)) {
      fail(`${field}.${key}`, 'must be a finite number');
    }
    result[key] = entry;
  }
  return result;
}

/** Validate and copy a record of booleans. */
function parseBooleanMap(value: unknown, field: string): Record<string, boolean> {
  if (!isRecord(value)) {
    fail(field, 'must be a non-null object');
  }
  const result: Record<string, boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'boolean') {
      fail(`${field}.${key}`, 'must be a boolean');
    }
    result[key] = entry;
  }
  return result;
}

/** Validate one trace action and return a fresh `Action` object. */
function parseAction(value: unknown, field: string): Action {
  if (!isRecord(value)) {
    fail(field, 'must be a non-null object');
  }
  const kind = value['kind'];
  if (typeof kind !== 'string') {
    fail(`${field}.kind`, 'must be a string');
  }
  const target = value['target'];
  if (target !== null && typeof target !== 'string') {
    fail(`${field}.target`, 'must be a string or null');
  }
  const actionValue = value['value'];
  if (actionValue !== null && (typeof actionValue !== 'number' || !Number.isFinite(actionValue))) {
    fail(`${field}.value`, 'must be a finite number or null');
  }
  return { kind, target, value: actionValue };
}

/** Validate one trace event and return a fresh `InputEvent` object. */
function parseEvent(value: unknown, index: number): InputEvent {
  const field = `trace[${String(index)}]`;
  if (!isRecord(value)) {
    fail(field, 'must be a non-null object');
  }
  const tick = parseTick(value['tick'], `${field}.tick`);
  const action = parseAction(value['action'], `${field}.action`);
  return { tick, action };
}

/** Validate the trace array and rebuild every event as a new object. */
function parseTrace(value: unknown): InputEvent[] {
  if (!Array.isArray(value)) {
    fail('trace', 'must be an array');
  }
  const entries: readonly unknown[] = value;
  const events: InputEvent[] = [];
  for (const [index, entry] of entries.entries()) {
    events.push(parseEvent(entry, index));
  }
  return events;
}

/** Validate the start condition and return a fresh `{ seed }` object. */
function parseStart(value: unknown): { seed: number } {
  if (!isRecord(value)) {
    fail('start', 'must be a non-null object');
  }
  const seed = parseFiniteNumber(value['seed'], 'start.seed');
  return { seed };
}

/** Validate the expected outcome and return a fresh `LogicalOutcome` object. */
function parseExpected(value: unknown): LogicalOutcome {
  if (!isRecord(value)) {
    fail('expected', 'must be a non-null object');
  }
  const phase = value['phase'];
  if (phase !== 'active' && phase !== 'resolved') {
    fail('expected.phase', "must be 'active' or 'resolved'");
  }
  const tick = parseTick(value['tick'], 'expected.tick');
  const counters = parseNumberMap(value['counters'], 'expected.counters');
  const flags = parseBooleanMap(value['flags'], 'expected.flags');
  const entityDigest = value['entityDigest'];
  if (typeof entityDigest !== 'string') {
    fail('expected.entityDigest', 'must be a string');
  }
  return { phase, tick, counters, flags, entityDigest };
}

/**
 * Narrow an untrusted value to a `ReplayFixture` with structural validation.
 *
 * Every validation failure throws an `Error` naming the offending field. The
 * returned object is fresh: its `start`, `trace`, each event, each action and
 * the `expected` maps are new objects, so callers cannot alias the parsed JSON.
 *
 * @param raw Parsed JSON value to validate.
 * @returns A fresh `ReplayFixture` built from the validated fields.
 * @throws Error If any required field is missing or malformed.
 */
export function parseReplayFixture(raw: unknown): ReplayFixture {
  if (!isRecord(raw)) {
    fail('fixture', 'must be a non-null object');
  }
  const id = parseNonEmptyString(raw['id'], 'id');
  const schemaVersion = parseFiniteNumber(raw['schemaVersion'], 'schemaVersion');
  const seed = parseFiniteNumber(raw['seed'], 'seed');
  const start = parseStart(raw['start']);
  const notes = parseNonEmptyString(raw['notes'], 'notes');
  const trace = parseTrace(raw['trace']);
  const expected = parseExpected(raw['expected']);
  return { id, schemaVersion, seed, start, trace, expected, notes };
}

/**
 * Read `discovery/replays/candidate-a-001.json` from disk and parse it.
 *
 * The path is resolved from this module's URL so it works regardless of the
 * working directory. A missing file throws the underlying file-read error.
 *
 * @returns A fresh `ReplayFixture` parsed from the fixture file.
 * @throws Error If the file cannot be read or fails structural validation.
 */
export function loadCandidateAFixture(): ReplayFixture {
  const text = readFileSync(CANDIDATE_A_FIXTURE_PATH, 'utf8');
  const parsed: unknown = JSON.parse(text);
  return parseReplayFixture(parsed);
}
