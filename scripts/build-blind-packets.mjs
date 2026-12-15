#!/usr/bin/env node
/**
 * Blind-packet construction.
 *
 * Reads the opaque `sealed-key-v1` envelope in `discovery/reviews/candidate-key.json`
 * and decodes it in-process (the mapping is never printed), then builds
 * `discovery/reviews/label-A/` and `discovery/reviews/label-B/`.
 * Each packet holds only:
 *   - `module-set.json`      the runtime module set reference (entry + file list)
 *   - `modules/*.ts`         the runtime module files, comments stripped and
 *                            candidate identifiers neutralized to the assigned label
 *   - `fixture.json`         the recorded trace and expected outcome (`notes` removed,
 *                            `id` neutralized)
 *   - `cue-vocabulary.json`  the cue kinds and cue field shape
 *
 * Provenance, authorship, predictions, authoring notes and candidate names are
 * withheld. After writing, every packet file is scanned and the build fails if
 * any candidate-name token or provenance field remains; the failure message
 * names only the label and file, never the matched token.
 *
 * File-name alias note: the Sprint 2 plan names
 * `discovery/reviews/ab-key.sealed.json` and `discovery/reviews/blind-ruling.md`;
 * this implementation uses the candidate brief's Decision Values names
 * `discovery/reviews/candidate-key.json` and `discovery/reviews/ruling.md`.
 *
 * Usage:
 *   node scripts/build-blind-packets.mjs [--root <path>] [--help]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { KEY_FILE_NAME, REVIEWS_DIR, decodeSealedKey } from './seal-labels.mjs';

/** Repository-relative directory holding the candidate module sets. */
export const MODULE_SOURCE_DIR = 'src/systems';

/** Repository-relative directory holding the recorded replay fixtures. */
export const REPLAY_DIR = 'discovery/replays';

/** The neutral labels the reviewer sees. */
export const LABELS = Object.freeze(['A', 'B']);

/** Field names that must never appear in a packet JSON object. */
export const FORBIDDEN_FIELDS = Object.freeze([
  'notes',
  'provenance',
  'author',
  'authors',
  'authorship',
  'prediction',
  'predictions',
  'predicted',
  'authoring',
  'brief',
  'cycle',
  'candidate',
]);

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;

const USAGE = [
  'Usage: node scripts/build-blind-packets.mjs [options]',
  '',
  'Options:',
  '  --root <path>  repository root (default: parent of scripts/)',
  '  --help, -h     print this help',
  '',
  'Builds discovery/reviews/label-A/ and discovery/reviews/label-B/ from the',
  'sealed key and the candidate module sets, then scans both packets for',
  'candidate names and provenance fields.',
].join('\n');

/** Raised when a packet still contains a candidate name or provenance field. */
export class PacketHygieneError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PacketHygieneError';
    this.code = 'E-PACKET-HYGIENE';
  }
}

/** Resolve the repository root from this script's location (scripts/..). */
export function resolveRepoRoot() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/**
 * Remove `//` and `/* *\/` comments outside string literals.
 *
 * A small character scanner keeps string contents intact so a `//` inside a
 * literal is not mistaken for a comment.
 */
export function stripComments(source) {
  let out = '';
  let index = 0;
  let state = 'code';
  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];
    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'line';
        index += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'block';
        index += 2;
        continue;
      }
      if (ch === "'") {
        state = 'single';
      } else if (ch === '"') {
        state = 'double';
      } else if (ch === '`') {
        state = 'template';
      }
      out += ch;
      index += 1;
      continue;
    }
    if (state === 'line') {
      if (ch === '\n') {
        state = 'code';
        out += ch;
      }
      index += 1;
      continue;
    }
    if (state === 'block') {
      if (ch === '*' && next === '/') {
        state = 'code';
        index += 2;
        continue;
      }
      if (ch === '\n') {
        out += ch;
      }
      index += 1;
      continue;
    }
    // Inside a string literal: keep escapes and the closing quote.
    if (ch === '\\') {
      out += ch;
      if (next !== undefined) {
        out += next;
      }
      index += 2;
      continue;
    }
    if (
      (state === 'single' && ch === "'") ||
      (state === 'double' && ch === '"') ||
      (state === 'template' && ch === '`')
    ) {
      state = 'code';
    }
    out += ch;
    index += 1;
  }
  return out;
}

/** Virtual directory the candidate module set is normalized against when rewriting imports. */
const CANDIDATE_SOURCE_PREFIX = 'src/systems/candidate';

/**
 * Rewrite repository-relative import paths and the fixture path to packet-relative references.
 *
 * Any relative specifier that escapes the candidate directory (`../…`) is
 * POSIX-normalized against `src/systems/candidate` (e.g. `../../core/index.js`
 * becomes `src/core/index.js`, `../index.js` becomes `src/systems/index.js`).
 * `./…` specifiers stay packet-relative.
 */
export function rewriteReferences(source) {
  const rewritten = source.replace(
    /(\bfrom\s+)(['"])(\.\.?\/[^'"]*)\2/g,
    (match, lead, quote, specifier) => {
      if (specifier.startsWith('./')) {
        return match;
      }
      const normalized = posix.normalize(posix.join(CANDIDATE_SOURCE_PREFIX, specifier));
      return `${lead}${quote}${normalized}${quote}`;
    },
  );
  return rewritten
    .replaceAll('discovery/replays/candidate-a-001.json', 'fixture.json')
    .replaceAll('discovery/replays/candidate-b-001.json', 'fixture.json');
}

const CANDIDATE_A_FAMILY = /CANDIDATE_A|CandidateA|candidateA|candidate-a|Candidate A|candidate A/;
const CANDIDATE_B_FAMILY = /CANDIDATE_B|CandidateB|candidateB|candidate-b|Candidate B|candidate B/;

/** Replace every candidate identifier token with the assigned neutral label token. */
export function neutralize(source, label) {
  const hasA = CANDIDATE_A_FAMILY.test(source);
  const hasB = CANDIDATE_B_FAMILY.test(source);
  if (hasA && hasB) {
    throw new Error('ambiguous packet: both candidate identifier families are present');
  }
  const upper = label;
  const lower = label.toLowerCase();
  const pairs = [
    ['CANDIDATE_A', `LABEL_${upper}`],
    ['CANDIDATE_B', `LABEL_${upper}`],
    ['CandidateA', `Label${upper}`],
    ['CandidateB', `Label${upper}`],
    ['candidateA', `label${upper}`],
    ['candidateB', `label${upper}`],
    ['candidate-a', `label-${lower}`],
    ['candidate-b', `label-${lower}`],
    ['Candidate A', `Label ${upper}`],
    ['Candidate B', `Label ${upper}`],
    ['candidate A', `label ${upper}`],
    ['candidate B', `label ${upper}`],
    // Generic fallbacks for any remaining bare word (e.g. a local variable name).
    ['CANDIDATE', 'LABEL'],
    ['Candidate', 'Label'],
    ['candidate', 'label'],
  ];
  let out = source;
  for (const [from, to] of pairs) {
    out = out.replaceAll(from, to);
  }
  return out;
}

/** Trim trailing whitespace, collapse runs of blank lines and end with one newline. */
export function tidy(source) {
  return `${source
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .trimEnd()}\n`;
}

/** Extract the cue kinds array literal from a candidate constants module. */
export function extractCueKinds(constantsSource, candidateId) {
  const prefix = candidateId === 'candidate-a' ? 'CANDIDATE_A' : 'CANDIDATE_B';
  const pattern = new RegExp(`${prefix}_CUE_KINDS[^=]*=\\s*\\[([^\\]]*)\\]`);
  const match = pattern.exec(constantsSource);
  if (match === null) {
    throw new Error('cue vocabulary not found in the constants module');
  }
  const body = match[1] ?? '';
  const kinds = [...body.matchAll(/'([^']+)'|"([^"]+)"/g)]
    .map((entry) => entry[1] ?? entry[2] ?? '')
    .filter((kind) => kind !== '');
  if (kinds.length === 0) {
    throw new Error('cue vocabulary is empty');
  }
  return kinds;
}

/** Walk a directory and return repository-style relative file paths, sorted. */
function listFiles(dir, prefix = '') {
  const out = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...listFiles(join(dir, entry.name), rel));
    } else {
      out.push(rel);
    }
  }
  return out;
}

/** Collect every key name in a parsed JSON value. */
function collectKeys(value, keys) {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectKeys(item, keys);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }
}

/**
 * Scan one packet directory for candidate names and provenance fields.
 *
 * Throws PacketHygieneError naming only the label and the offending file; the
 * matched token is never printed.
 */
export function scanPacket(packetDir, label) {
  const files = listFiles(packetDir);
  for (const rel of files) {
    const text = readFileSync(join(packetDir, ...rel.split('/')), 'utf8');
    if (/candidate/i.test(text)) {
      throw new PacketHygieneError(`packet hygiene violation in label-${label}: ${rel}`);
    }
    if (/\b(provenance|authorship|authoring|prediction|predictions|predicted)\b/i.test(text)) {
      throw new PacketHygieneError(`packet hygiene violation in label-${label}: ${rel}`);
    }
    if (rel.endsWith('.json')) {
      const keys = new Set();
      collectKeys(JSON.parse(text), keys);
      for (const key of keys) {
        if (FORBIDDEN_FIELDS.includes(key.toLowerCase())) {
          throw new PacketHygieneError(`packet hygiene violation in label-${label}: ${rel}`);
        }
      }
    }
  }
  return files;
}

/**
 * Build one labelled packet from the candidate's runtime module set, fixture
 * and cue vocabulary.
 */
export function buildPacket({ root, label, candidateId }) {
  const packetDir = resolve(root, REVIEWS_DIR, `label-${label}`);
  const modulesDir = join(packetDir, 'modules');
  const sourceDir = resolve(root, MODULE_SOURCE_DIR, candidateId);
  if (!existsSync(sourceDir)) {
    throw new Error(`module set not found for label ${label}`);
  }
  const names = readdirSync(sourceDir)
    .filter((name) => name.endsWith('.ts'))
    .sort();
  if (names.length === 0) {
    throw new Error(`module set is empty for label ${label}`);
  }

  rmSync(packetDir, { recursive: true, force: true });
  mkdirSync(modulesDir, { recursive: true });

  let constantsSource = '';
  for (const name of names) {
    const raw = readFileSync(join(sourceDir, name), 'utf8');
    if (name === 'constants.ts') {
      constantsSource = raw;
    }
    const sanitized = tidy(neutralize(rewriteReferences(stripComments(raw)), label));
    writeFileSync(join(modulesDir, name), sanitized, 'utf8');
  }

  const cueKinds = extractCueKinds(constantsSource, candidateId);

  const fixturePath = resolve(root, REPLAY_DIR, `${candidateId}-001.json`);
  if (!existsSync(fixturePath)) {
    throw new Error(`fixture not found for label ${label}`);
  }
  const sourceFixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
  const fixture = {
    id: `label-${label.toLowerCase()}-001`,
    schemaVersion: sourceFixture.schemaVersion,
    seed: sourceFixture.seed,
    start: sourceFixture.start,
    trace: sourceFixture.trace,
    expected: sourceFixture.expected,
  };
  writeFileSync(join(packetDir, 'fixture.json'), `${JSON.stringify(fixture, null, 2)}\n`, 'utf8');

  const moduleSet = { packet: `label-${label}`, entry: 'index.ts', files: names };
  writeFileSync(
    join(packetDir, 'module-set.json'),
    `${JSON.stringify(moduleSet, null, 2)}\n`,
    'utf8',
  );

  const cueVocabulary = {
    packet: `label-${label}`,
    cueKinds,
    fields: {
      kind: 'one of cueKinds',
      subject: null,
      intensity: '1 when the cue kind is not no-change, 0 for no-change',
      label: null,
    },
  };
  writeFileSync(
    join(packetDir, 'cue-vocabulary.json'),
    `${JSON.stringify(cueVocabulary, null, 2)}\n`,
    'utf8',
  );

  const files = scanPacket(packetDir, label);
  return { label, packetDir, moduleFiles: names.length, files };
}

/** Parse CLI arguments into an options object. */
export function parseArgs(argv) {
  const result = { root: null, help: false };
  let index = 0;
  while (index < argv.length) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      result.help = true;
    } else if (arg === '--root') {
      index += 1;
      const value = argv[index];
      if (value === undefined || value === '') {
        throw new Error('missing value for --root');
      }
      result.root = value;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
    index += 1;
  }
  return result;
}

/** CLI entry: builds both packets and prints a summary that never names a candidate. */
export function main(argv) {
  try {
    const args = parseArgs(argv);
    if (args.help) {
      process.stdout.write(`${USAGE}\n`);
      return EXIT_OK;
    }
    const root = resolve(args.root ?? resolveRepoRoot());
    const keyPath = resolve(root, REVIEWS_DIR, KEY_FILE_NAME);
    if (!existsSync(keyPath)) {
      throw new Error('sealed key not found; run scripts/seal-labels.mjs first');
    }
    const key = decodeSealedKey(JSON.parse(readFileSync(keyPath, 'utf8')));
    const assignments = [
      { label: 'A', candidateId: key.labelA },
      { label: 'B', candidateId: key.labelB },
    ];
    for (const assignment of assignments) {
      const result = buildPacket({
        root,
        label: assignment.label,
        candidateId: assignment.candidateId,
      });
      process.stdout.write(
        `build-blind-packets: label-${result.label}: ${String(result.moduleFiles)} module files, fixture, cue vocabulary; hygiene clean\n`,
      );
    }
    return EXIT_OK;
  } catch (error) {
    process.stderr.write(
      `build-blind-packets: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return EXIT_ERROR;
  }
}

const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
