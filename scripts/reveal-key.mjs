#!/usr/bin/env node
/**
 * Key reveal after the ruling lock.
 *
 * Refuses to reveal until every lock condition holds:
 *   1. `discovery/reviews/ruling.lock` equals the SHA-256 of the pre-reveal
 *      `discovery/reviews/ruling.md` content (everything before the
 *      line-anchored `## Revealed Key` heading);
 *   2. a git commit exists whose message contains that lock digest as a full
 *      64-hex token (the ruling is gitignored, so the commit message is the
 *      lock record);
 *   3. `discovery/reviews/key.digest` equals the SHA-256 of the exact
 *      `discovery/reviews/candidate-key.json` bytes.
 *
 * Only then is the opaque `sealed-key-v1` envelope in `candidate-key.json`
 * decoded, the revealed-key section appended to `ruling.md`, and
 * `discovery/reviews/ab-key.revealed.json` written with the mapping, the lock
 * digest, the lock commit and the reviewer.
 *
 * File-name alias note: the Sprint 2 plan names
 * `discovery/reviews/ab-key.sealed.json` and `discovery/reviews/blind-ruling.md`;
 * this implementation uses the candidate brief's Decision Values names
 * `discovery/reviews/candidate-key.json` and `discovery/reviews/ruling.md`.
 *
 * Usage:
 *   node scripts/reveal-key.mjs [--root <path>] [--reviewer <name>] [--help]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  DIGEST_FILE_NAME,
  KEY_FILE_NAME,
  REVIEWS_DIR,
  computeSha256,
  decodeSealedKey,
} from './seal-labels.mjs';

/** File name of the locked review ruling. */
export const RULING_FILE_NAME = 'ruling.md';

/** File name of the SHA-256 digest of the locked ruling. */
export const LOCK_FILE_NAME = 'ruling.lock';

/** File name of the revealed-key record. */
export const REVEALED_FILE_NAME = 'ab-key.revealed.json';

/** Heading that starts the revealed-key section appended after the lock commit. */
export const REVEALED_HEADING = '## Revealed Key';

/** Default reviewer identity: the release-engineering role, which built neither candidate. */
export const DEFAULT_REVIEWER = 'platform (release-engineering; built neither candidate)';

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;

const USAGE = [
  'Usage: node scripts/reveal-key.mjs [options]',
  '',
  'Options:',
  '  --root <path>       repository root (default: parent of scripts/)',
  '  --reviewer <name>   reviewer identity recorded in the revealed key',
  '  --help, -h          print this help',
  '',
  'Verifies ruling.lock against ruling.md and a commit message, then reveals',
  'the label-to-candidate mapping in ruling.md and ab-key.revealed.json.',
].join('\n');

/** Resolve the repository root from this script's location (scripts/..). */
export function resolveRepoRoot() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/** Line-anchored heading that starts the revealed-key section. */
const REVEALED_HEADING_PATTERN = /^## Revealed Key[ 	]*$/m;

/** Return the pre-reveal portion of the ruling text (everything before the revealed heading). */
export function readLockedPrefix(rulingText) {
  const match = REVEALED_HEADING_PATTERN.exec(rulingText);
  return match === null ? rulingText : rulingText.slice(0, match.index);
}

/** Find the commit whose message contains `digest` as a full 64-hex token, or null. */
export function findLockCommit(root, digest) {
  if (!/^[0-9a-f]{64}$/.test(digest)) {
    return null;
  }
  const tokenPattern = new RegExp(`(?<![0-9a-f])${digest}(?![0-9a-f])`);
  const output = execFileSync('git', ['-C', root, 'log', '--format=%H%x1f%B%x1e'], {
    encoding: 'utf8',
  });
  for (const record of output.split('\x1e')) {
    const trimmed = record.trim();
    if (trimmed === '') {
      continue;
    }
    const separator = trimmed.indexOf('\x1f');
    if (separator === -1) {
      continue;
    }
    const hash = trimmed.slice(0, separator).trim();
    const body = trimmed.slice(separator + 1);
    if (tokenPattern.test(body)) {
      return hash;
    }
  }
  return null;
}

/** Verify the lock digest and the lock commit before any key access. */
export function verifyLock(root) {
  const rulingPath = resolve(root, REVIEWS_DIR, RULING_FILE_NAME);
  const lockPath = resolve(root, REVIEWS_DIR, LOCK_FILE_NAME);
  if (!existsSync(rulingPath)) {
    throw new Error(`ruling not found: ${rulingPath}`);
  }
  if (!existsSync(lockPath)) {
    throw new Error(`ruling lock not found: ${lockPath}`);
  }
  const rulingText = readFileSync(rulingPath, 'utf8');
  const prefix = readLockedPrefix(rulingText);
  const expected = readFileSync(lockPath, 'utf8').trim();
  const actual = computeSha256(Buffer.from(prefix, 'utf8'));
  if (actual !== expected) {
    throw new Error('ruling.lock does not match the locked ruling content');
  }
  const lockCommit = findLockCommit(root, expected);
  if (lockCommit === null) {
    throw new Error('no commit message contains the ruling lock digest');
  }
  const keyPath = resolve(root, REVIEWS_DIR, KEY_FILE_NAME);
  const keyDigestPath = resolve(root, REVIEWS_DIR, DIGEST_FILE_NAME);
  if (!existsSync(keyPath)) {
    throw new Error(`sealed key not found: ${keyPath}`);
  }
  if (!existsSync(keyDigestPath)) {
    throw new Error(`key digest not found: ${keyDigestPath}`);
  }
  const keyDigest = computeSha256(readFileSync(keyPath));
  const recordedKeyDigest = readFileSync(keyDigestPath, 'utf8').trim();
  if (keyDigest !== recordedKeyDigest) {
    throw new Error('key.digest does not match the sealed key file bytes');
  }
  return {
    rulingPath,
    lockPath,
    rulingText,
    prefix,
    digest: expected,
    lockCommit,
    keyPath,
    keyDigest,
  };
}

/** Reveal the mapping after the lock is verified, appending the revealed-key section. */
export function revealKey(options = {}) {
  const root = resolve(options.root ?? resolveRepoRoot());
  const reviewer = options.reviewer ?? DEFAULT_REVIEWER;
  const verified = verifyLock(root);
  const envelope = JSON.parse(readFileSync(verified.keyPath, 'utf8'));
  const key = decodeSealedKey(envelope);
  const revealedAtUtc = options.now ?? new Date().toISOString();
  const revealed = {
    labelA: key.labelA,
    labelB: key.labelB,
    lockedRulingSha256: verified.digest,
    lockCommit: verified.lockCommit,
    revealedAtUtc,
    reviewer,
  };
  const section = [
    REVEALED_HEADING,
    '',
    `Revealed at ${revealedAtUtc} after lock commit \`${verified.lockCommit}\` (ruling SHA-256 \`${verified.digest}\`).`,
    '',
    '| Label | Candidate |',
    '|---|---|',
    `| A | \`${key.labelA}\` |`,
    `| B | \`${key.labelB}\` |`,
    '',
    `Reviewer: ${reviewer}.`,
    '',
  ].join('\n');
  const alreadyRevealed = REVEALED_HEADING_PATTERN.test(verified.rulingText);
  const nextText = alreadyRevealed ? verified.rulingText : `${verified.rulingText}${section}`;
  writeFileSync(verified.rulingPath, nextText, 'utf8');
  const revealedPath = resolve(root, REVIEWS_DIR, REVEALED_FILE_NAME);
  writeFileSync(revealedPath, `${JSON.stringify(revealed, null, 2)}\n`, 'utf8');
  return { ...revealed, revealedPath, rulingPath: verified.rulingPath };
}

/** Parse CLI arguments into an options object. */
export function parseArgs(argv) {
  const result = { root: null, reviewer: null, help: false };
  let index = 0;
  while (index < argv.length) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      result.help = true;
    } else if (arg === '--root' || arg === '--reviewer') {
      index += 1;
      const value = argv[index];
      if (value === undefined || value === '') {
        throw new Error(`missing value for ${arg}`);
      }
      if (arg === '--root') {
        result.root = value;
      } else {
        result.reviewer = value;
      }
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
    index += 1;
  }
  return result;
}

/** CLI entry: reveals the mapping only after the lock checks pass. */
export function main(argv) {
  try {
    const args = parseArgs(argv);
    if (args.help) {
      process.stdout.write(`${USAGE}\n`);
      return EXIT_OK;
    }
    const result = revealKey({
      root: args.root ?? undefined,
      reviewer: args.reviewer ?? undefined,
    });
    process.stdout.write(`reveal-key: label A -> ${result.labelA}\n`);
    process.stdout.write(`reveal-key: label B -> ${result.labelB}\n`);
    process.stdout.write(`reveal-key: lockCommit=${result.lockCommit}\n`);
    process.stdout.write(`reveal-key: lockedRulingSha256=${result.lockedRulingSha256}\n`);
    process.stdout.write(`reveal-key: reviewer=${result.reviewer}\n`);
    return EXIT_OK;
  } catch (error) {
    process.stderr.write(
      `reveal-key: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return EXIT_ERROR;
  }
}

const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
