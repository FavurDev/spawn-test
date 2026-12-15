import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { REVIEWS_DIR, computeSha256, sealLabels } from '../../scripts/seal-labels.mjs';
import {
  LOCK_FILE_NAME,
  REVEALED_FILE_NAME,
  REVEALED_HEADING,
  RULING_FILE_NAME,
  findLockCommit,
  readLockedPrefix,
  revealKey,
  verifyLock,
} from '../../scripts/reveal-key.mjs';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function git(root: string, args: string[]): string {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
}

function initRepo(root: string): void {
  git(root, ['init', '-q']);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test Reviewer']);
  git(root, ['config', 'commit.gpgsign', 'false']);
}

const RULING_TEXT = [
  '# Blind Ruling',
  '',
  'Preference: B',
  '',
  '## Independence limitation',
  '',
  'The reviewer had prior knowledge of the candidate sources.',
  '',
].join('\n');

interface LockFixture {
  root: string;
  reviewsDir: string;
  rulingPath: string;
  lockPath: string;
  keyPath: string;
  digestPath: string;
  digest: string;
  lockCommit: string;
}

function makeLockedFixture(message?: (digest: string) => string): LockFixture {
  const root = makeTempDir('reveal-key-');
  initRepo(root);
  const sealed = sealLabels({
    root,
    draw: 1,
    now: '2026-12-15T12:00:00.000Z',
    nonceHex: 'd'.repeat(64),
  });
  const reviewsDir = join(root, ...REVIEWS_DIR.split('/'));
  const rulingPath = join(reviewsDir, RULING_FILE_NAME);
  const lockPath = join(reviewsDir, LOCK_FILE_NAME);
  writeFileSync(rulingPath, RULING_TEXT, 'utf8');
  const digest = computeSha256(Buffer.from(RULING_TEXT, 'utf8'));
  writeFileSync(lockPath, `${digest}\n`, 'utf8');
  git(root, ['add', '-A']);
  const commitMessage = message === undefined ? `lock ruling ${digest}` : message(digest);
  git(root, ['commit', '-q', '-m', commitMessage]);
  const lockCommit = git(root, ['rev-parse', 'HEAD']).trim();
  return {
    root,
    reviewsDir,
    rulingPath,
    lockPath,
    keyPath: sealed.keyPath,
    digestPath: sealed.digestPath,
    digest,
    lockCommit,
  };
}

describe('readLockedPrefix', () => {
  it('splits only at a line-anchored Revealed Key heading', () => {
    const text = `${RULING_TEXT}${REVEALED_HEADING}\n\n| A | candidate-b |\n`;
    expect(readLockedPrefix(text)).toBe(RULING_TEXT);
  });

  it('does not split on an inline prose mention of the heading', () => {
    const text = `${RULING_TEXT}The ${REVEALED_HEADING} section is appended after the lock.\n`;
    expect(readLockedPrefix(text)).toBe(text);
  });

  it('returns the full text when no heading is present', () => {
    expect(readLockedPrefix(RULING_TEXT)).toBe(RULING_TEXT);
  });
});

describe('findLockCommit', () => {
  it('finds the commit whose message contains the full digest token', () => {
    const fixture = makeLockedFixture();
    expect(findLockCommit(fixture.root, fixture.digest)).toBe(fixture.lockCommit);
  });

  it('rejects a truncated digest or a digest embedded in a longer hex string', () => {
    const fixture = makeLockedFixture((digest) => `lock ruling ${digest.slice(0, 16)}`);
    expect(findLockCommit(fixture.root, fixture.digest)).toBeNull();

    const embedded = makeLockedFixture((digest) => `lock ruling a${digest}`);
    expect(findLockCommit(embedded.root, embedded.digest)).toBeNull();
  });

  it('returns null for a non-hex digest', () => {
    const fixture = makeLockedFixture();
    expect(findLockCommit(fixture.root, 'not-a-sha256-digest')).toBeNull();
  });
});

describe('verifyLock', () => {
  it('accepts a matching ruling digest, lock commit and key digest', () => {
    const fixture = makeLockedFixture();
    const verified = verifyLock(fixture.root);
    expect(verified.digest).toBe(fixture.digest);
    expect(verified.lockCommit).toBe(fixture.lockCommit);
    expect(verified.keyDigest).toBe(computeSha256(readFileSync(fixture.keyPath)));
  });

  it('rejects a tampered ruling', () => {
    const fixture = makeLockedFixture();
    writeFileSync(fixture.rulingPath, `${RULING_TEXT}Preference: A\n`, 'utf8');
    expect(() => verifyLock(fixture.root)).toThrow(/does not match/);
  });

  it('rejects when no commit message contains the lock digest', () => {
    const fixture = makeLockedFixture(() => 'commit without the digest');
    expect(() => verifyLock(fixture.root)).toThrow(/no commit message/);
  });

  it('rejects when key.digest does not match the sealed key file bytes', () => {
    const fixture = makeLockedFixture();
    writeFileSync(fixture.digestPath, `${'0'.repeat(64)}\n`, 'utf8');
    expect(() => verifyLock(fixture.root)).toThrow(/key\.digest/);
  });
});

describe('revealKey', () => {
  it('refuses to open the key when the lock fails', () => {
    const fixture = makeLockedFixture();
    writeFileSync(fixture.rulingPath, `${RULING_TEXT}Preference: A\n`, 'utf8');
    const rulingBefore = readFileSync(fixture.rulingPath, 'utf8');

    expect(() => revealKey({ root: fixture.root })).toThrow();
    expect(existsSync(join(fixture.reviewsDir, REVEALED_FILE_NAME))).toBe(false);
    expect(readFileSync(fixture.rulingPath, 'utf8')).toBe(rulingBefore);
  });

  it('decodes the sealed envelope and records the revealed mapping after the lock', () => {
    const fixture = makeLockedFixture();
    const result = revealKey({
      root: fixture.root,
      reviewer: 'test reviewer',
      now: '2026-12-15T13:00:00.000Z',
    });

    expect(result.labelA).toBe('candidate-b');
    expect(result.labelB).toBe('candidate-a');
    expect(result.lockedRulingSha256).toBe(fixture.digest);
    expect(result.lockCommit).toBe(fixture.lockCommit);
    expect(result.revealedAtUtc).toBe('2026-12-15T13:00:00.000Z');
    expect(result.reviewer).toBe('test reviewer');

    const revealedPath = join(fixture.reviewsDir, REVEALED_FILE_NAME);
    const revealed: unknown = JSON.parse(readFileSync(revealedPath, 'utf8'));
    expect(revealed).toEqual({
      labelA: 'candidate-b',
      labelB: 'candidate-a',
      lockedRulingSha256: fixture.digest,
      lockCommit: fixture.lockCommit,
      revealedAtUtc: '2026-12-15T13:00:00.000Z',
      reviewer: 'test reviewer',
    });

    const ruling = readFileSync(fixture.rulingPath, 'utf8');
    expect(ruling.startsWith(RULING_TEXT)).toBe(true);
    expect(ruling).toContain(REVEALED_HEADING);
    expect(ruling).toContain('| A | `candidate-b` |');
    expect(ruling).toContain('| B | `candidate-a` |');
  });

  it('is idempotent: a second reveal does not duplicate the revealed section', () => {
    const fixture = makeLockedFixture();
    revealKey({ root: fixture.root, now: '2026-12-15T13:00:00.000Z' });
    revealKey({ root: fixture.root, now: '2026-12-15T13:05:00.000Z' });
    const ruling = readFileSync(fixture.rulingPath, 'utf8');
    const occurrences = ruling.split(REVEALED_HEADING).length - 1;
    expect(occurrences).toBe(1);
  });
});
