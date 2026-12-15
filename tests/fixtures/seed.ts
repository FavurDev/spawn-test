/**
 * Seed replay fixture reader (Sprint 2, Task 7).
 *
 * Reads `discovery/replays/seed-001.json` from disk and narrows the parsed JSON
 * to a `ReplayFixture` by delegating to `parseReplayFixture` from
 * `tests/fixtures/candidate-a.ts` (structural validation only, fresh object
 * graph per call). Validation failures therefore carry that parser's
 * `candidate-a fixture:` error prefix; this is accepted because the seed
 * fixture is the selected candidate's recorded trace.
 *
 * `discovery/` is gitignored, so the fixture file exists on disk only after the
 * implementation step writes it; a missing file surfaces as a file-read error.
 * Every call returns a fresh object graph, so tests cannot alias the parsed
 * JSON or each other's fixture.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ReplayFixture } from '../../src/core/index.js';
import { parseReplayFixture } from './candidate-a.js';

/**
 * Absolute filesystem path of the seed replay fixture, resolved from this
 * module's location so it works regardless of the working directory.
 */
export const SEED_FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'discovery',
  'replays',
  'seed-001.json',
);

/**
 * Read `discovery/replays/seed-001.json` from disk and parse it.
 *
 * The path is resolved from this module's URL so it works regardless of the
 * working directory. A missing file throws the underlying file-read error.
 *
 * @returns A fresh `ReplayFixture` parsed from the seed fixture file.
 * @throws Error If the file cannot be read or fails structural validation.
 */
export function loadSeedFixture(): ReplayFixture {
  const text = readFileSync(SEED_FIXTURE_PATH, 'utf8');
  const parsed: unknown = JSON.parse(text);
  return parseReplayFixture(parsed);
}
