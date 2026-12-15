#!/usr/bin/env node
/**
 * Blind-comparison label sealing.
 *
 * Assigns the neutral labels 'A' and 'B' to the two candidates by a fair
 * CSPRNG draw (one unbiased bit from `crypto.randomInt(0, 2)`), writes
 * `discovery/reviews/candidate-key.json` with exactly four string fields
 * (`labelA`, `labelB`, `sealedAtUtc`, `nonce`), computes the SHA-256 digest of
 * that file's exact bytes, writes the digest to `discovery/reviews/key.digest`,
 * and prints ONLY the digest.
 *
 * The mapping is never printed: stdout carries the 64-character hex digest and
 * nothing else. An existing sealed key is never overwritten.
 *
 * Usage:
 *   node scripts/seal-labels.mjs [--root <path>] [--help]
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** The two candidate identifiers that may be assigned to a label. */
export const CANDIDATE_IDS = Object.freeze(['candidate-a', 'candidate-b']);

/** The neutral labels the reviewer sees. */
export const LABELS = Object.freeze(['A', 'B']);

/** Repository-relative directory holding the sealed key and digest. */
export const REVIEWS_DIR = 'discovery/reviews';

/** File name of the sealed label-to-candidate mapping. */
export const KEY_FILE_NAME = 'candidate-key.json';

/** File name of the SHA-256 digest of the sealed key file. */
export const DIGEST_FILE_NAME = 'key.digest';

/** Nonce length in random bytes (64 lowercase hex characters). */
export const NONCE_BYTES = 32;

/** Minimum nonce shape required by the candidate brief. */
export const NONCE_PATTERN = /^[0-9a-f]{32,}$/;

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;

const USAGE = [
  'Usage: node scripts/seal-labels.mjs [options]',
  '',
  'Options:',
  '  --root <path>  repository root (default: parent of scripts/)',
  '  --help, -h     print this help',
  '',
  'Writes discovery/reviews/candidate-key.json and discovery/reviews/key.digest,',
  'then prints only the SHA-256 digest of the sealed key file.',
].join('\n');

/** Raised when a sealed key already exists at the target path. */
export class SealExistsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SealExistsError';
    this.code = 'E-SEAL-EXISTS';
  }
}

/** Resolve the repository root from this script's location (scripts/..). */
export function resolveRepoRoot() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/** Compute the lowercase hex SHA-256 digest of a string or byte buffer. */
export function computeSha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Map a fair draw bit to the label assignment.
 *
 * `draw` is one unbiased bit: `0` assigns label 'A' to `candidate-a` and 'B' to
 * `candidate-b`; `1` swaps them. The two labels always cover both candidates.
 */
export function drawLabelAssignment(draw) {
  if (draw !== 0 && draw !== 1) {
    throw new RangeError(`draw must be 0 or 1, got: ${String(draw)}`);
  }
  const labelA = CANDIDATE_IDS[draw];
  const labelB = CANDIDATE_IDS[1 - draw];
  return { labelA, labelB };
}

/**
 * Build the sealed key object with exactly four string fields.
 *
 * `draw`, `now` and `nonceHex` are injectable so tests can pin the assignment;
 * production callers omit them and receive a CSPRNG draw, the current UTC time
 * and a fresh 32-byte nonce.
 */
export function buildKey(options = {}) {
  const draw = options.draw ?? randomInt(0, 2);
  const { labelA, labelB } = drawLabelAssignment(draw);
  const sealedAtUtc = options.now ?? new Date().toISOString();
  const nonce = options.nonceHex ?? randomBytes(NONCE_BYTES).toString('hex');
  if (typeof sealedAtUtc !== 'string' || Number.isNaN(Date.parse(sealedAtUtc))) {
    throw new RangeError('sealedAtUtc must be an ISO-8601 timestamp string');
  }
  if (typeof nonce !== 'string' || !NONCE_PATTERN.test(nonce)) {
    throw new RangeError('nonce must be at least 32 lowercase hex characters');
  }
  return { labelA, labelB, sealedAtUtc, nonce };
}

/** True when `value` is a well-formed sealed key with exactly four string fields. */
export function validateKey(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const keys = Object.keys(value).sort();
  const expected = ['labelA', 'labelB', 'nonce', 'sealedAtUtc'];
  if (keys.length !== expected.length) {
    return false;
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (keys[index] !== expected[index]) {
      return false;
    }
  }
  const { labelA, labelB, sealedAtUtc, nonce } = value;
  if (typeof labelA !== 'string' || typeof labelB !== 'string') {
    return false;
  }
  if (typeof sealedAtUtc !== 'string' || typeof nonce !== 'string') {
    return false;
  }
  if (!CANDIDATE_IDS.includes(labelA) || !CANDIDATE_IDS.includes(labelB)) {
    return false;
  }
  if (labelA === labelB) {
    return false;
  }
  if (!NONCE_PATTERN.test(nonce)) {
    return false;
  }
  return !Number.isNaN(Date.parse(sealedAtUtc));
}

/**
 * Seal the labels: write the key file and its digest, and return the digest.
 *
 * Refuses to overwrite an existing sealed key so the mapping is immutable once
 * written. The returned object never carries the mapping.
 */
export function sealLabels(options = {}) {
  const root = resolve(options.root ?? resolveRepoRoot());
  const reviewsDir = resolve(root, REVIEWS_DIR);
  const keyPath = join(reviewsDir, KEY_FILE_NAME);
  const digestPath = join(reviewsDir, DIGEST_FILE_NAME);
  if (existsSync(keyPath)) {
    throw new SealExistsError(`sealed key already exists: ${keyPath}`);
  }
  const key = buildKey(options);
  const keyText = `${JSON.stringify(key, null, 2)}\n`;
  const digest = computeSha256(Buffer.from(keyText, 'utf8'));
  mkdirSync(reviewsDir, { recursive: true });
  writeFileSync(keyPath, keyText, 'utf8');
  writeFileSync(digestPath, `${digest}\n`, 'utf8');
  return { digest, keyPath, digestPath };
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

/** CLI entry: prints ONLY the digest, or an error message on stderr. */
export function main(argv) {
  try {
    const args = parseArgs(argv);
    if (args.help) {
      process.stdout.write(`${USAGE}\n`);
      return EXIT_OK;
    }
    const result = sealLabels({ root: args.root ?? undefined });
    process.stdout.write(`${result.digest}\n`);
    return EXIT_OK;
  } catch (error) {
    process.stderr.write(
      `seal-labels: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return EXIT_ERROR;
  }
}

const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
