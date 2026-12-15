#!/usr/bin/env node
/**
 * Headless candidate showcase — replays both recorded candidate fixtures through
 * the core replay harness and prints, for each candidate, its label, trace,
 * normalized outcome and predicted visible outcome, then states whether the two
 * outcomes differ.
 *
 * Fixtures are read from discovery/replays/ (candidate-a-001.json and
 * candidate-b-001.json). The core is imported from the compiled barrel
 * ../dist/core/index.js (resolved relative to this script, not the working
 * directory), so `npm run build` must run before this script — the `demo`
 * package script chains the build first.
 *
 * Note on compareOutcomes: it labels its first argument `expected` and its
 * second `actual` in the diff text. This showcase passes candidate A first and
 * candidate B second, so a diff line reads "expected <A value>, actual <B value>".
 *
 * The script performs no network access, no subprocess execution, no writes and
 * no ambient time reads; output is identical on every run.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { compareOutcomes, runReplay } from '../dist/core/index.js';

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;

/** Resolve the repository root from this script's location (scripts/..). */
export function resolveRepoRoot() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

const REPO_ROOT = resolveRepoRoot();

/** Ordered candidate list: label and fixture path for each candidate. */
export const CANDIDATES = Object.freeze([
  {
    label: 'candidate-a',
    fixturePath: join(REPO_ROOT, 'discovery', 'replays', 'candidate-a-001.json'),
  },
  {
    label: 'candidate-b',
    fixturePath: join(REPO_ROOT, 'discovery', 'replays', 'candidate-b-001.json'),
  },
]);

/** Read and parse one fixture JSON file from disk. */
export function readFixture(fixturePath) {
  const text = readFileSync(fixturePath, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`fixture is not valid JSON: ${fixturePath}: ${reason}`);
  }
}

/** Replay one candidate's fixture through core runReplay and package the result. */
export function replayCandidate(candidate) {
  const fixture = readFixture(candidate.fixturePath);
  const result = runReplay(fixture);
  return { label: candidate.label, fixture, result };
}

/** Render a possibly-null scalar for a trace line. */
function renderScalar(value) {
  return value === null || value === undefined ? 'null' : String(value);
}

/** Render the ordered input trace as one indented line per event. */
export function formatTrace(trace) {
  const lines = [];
  for (const event of trace) {
    const action = event.action;
    lines.push(
      `    tick ${String(event.tick)}: ${String(action.kind)} target=${renderScalar(action.target)} value=${renderScalar(action.value)}`,
    );
  }
  return lines;
}

/** Render a LogicalOutcome as one deterministic JSON line with fixed field order. */
export function formatOutcome(outcome) {
  return JSON.stringify({
    phase: outcome.phase,
    tick: outcome.tick,
    counters: outcome.counters,
    flags: outcome.flags,
    entityDigest: outcome.entityDigest,
  });
}

/** Render one candidate's full report block. */
export function formatCandidateReport(entry) {
  const lines = [];
  lines.push(`candidate: ${entry.label}`);
  lines.push(`  fixture: ${entry.fixture.id}`);
  lines.push(`  start: ${JSON.stringify(entry.fixture.start)}`);
  lines.push('  trace:');
  for (const line of formatTrace(entry.fixture.trace)) {
    lines.push(line);
  }
  lines.push(`  normalized outcome: ${formatOutcome(entry.result.outcome)}`);
  lines.push(`  predicted visible outcome: ${entry.fixture.notes}`);
  lines.push(
    `  divergence: ${entry.result.divergedAtTick === null ? 'none' : `first diverging tick ${String(entry.result.divergedAtTick)}`}`,
  );
  return lines;
}

/** State whether the two normalized outcomes differ and list the differences. */
export function formatComparison(entryA, entryB) {
  const comparison = compareOutcomes(entryA.result.outcome, entryB.result.outcome);
  const lines = [];
  lines.push(`outcomes differ: ${comparison.equal ? 'no' : 'yes'}`);
  for (const diff of comparison.diffs) {
    lines.push(`  diff: ${diff}`);
  }
  return lines;
}

/** Assemble the complete stdout report. */
export function formatShowcase(entries) {
  const lines = [];
  lines.push('showcase: headless candidate showcase');
  const startA = entries[0].fixture.start;
  const startB = entries[1].fixture.start;
  if (JSON.stringify(startA) === JSON.stringify(startB)) {
    lines.push(`starting condition: identical (seed ${String(startA.seed)})`);
  } else {
    lines.push(
      `starting condition: DIFFERENT (${JSON.stringify(startA)} vs ${JSON.stringify(startB)})`,
    );
  }
  for (const entry of entries) {
    lines.push('');
    for (const line of formatCandidateReport(entry)) {
      lines.push(line);
    }
  }
  lines.push('');
  for (const line of formatComparison(entries[0], entries[1])) {
    lines.push(line);
  }
  return lines.join('\n');
}

/** CLI entry — run the showcase and return the process exit code. */
export function main(argv) {
  void argv;
  try {
    const entries = [];
    for (const candidate of CANDIDATES) {
      entries.push(replayCandidate(candidate));
    }
    const report = formatShowcase(entries);
    process.stdout.write(`${report}\n`);
    return EXIT_OK;
  } catch (error) {
    process.stderr.write(
      `showcase: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return EXIT_ERROR;
  }
}

const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
