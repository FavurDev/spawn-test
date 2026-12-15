import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import {
  CANDIDATE_IDS,
  DIGEST_FILE_NAME,
  KEY_FILE_NAME,
  REVIEWS_DIR,
  computeSha256,
  drawLabelAssignment,
  sealLabels,
  validateKey,
} from '../../scripts/seal-labels.mjs';

const SCRIPT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'scripts',
  'seal-labels.mjs',
);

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

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [SCRIPT_PATH, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseKeyFile(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) {
    throw new Error('candidate-key.json is not a JSON object');
  }
  return parsed;
}

function stringField(record: Record<string, unknown>, name: string): string {
  const value = record[name];
  if (typeof value !== 'string') {
    throw new Error(`expected string field: ${name}`);
  }
  return value;
}

function keyPaths(root: string): { keyPath: string; digestPath: string } {
  const reviewsDir = join(root, ...REVIEWS_DIR.split('/'));
  return {
    keyPath: join(reviewsDir, KEY_FILE_NAME),
    digestPath: join(reviewsDir, DIGEST_FILE_NAME),
  };
}

describe('seal-labels CLI', () => {
  it('prints only the digest and never a readable label-to-candidate mapping', () => {
    // Arrange
    const root = makeTempDir('seal-labels-cli-');

    // Act
    const cli = runCli(['--root', root]);

    // Assert: stdout is exactly one line holding the 64-character hex digest.
    expect(cli.status).toBe(0);
    const digest = cli.stdout.trim();
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(cli.stdout).toBe(`${digest}\n`);

    // No candidate name and no mapping field appears in the printed output.
    const forbidden = [
      'candidate-a',
      'candidate-b',
      'labelA',
      'labelB',
      'sealedAtUtc',
      'nonce',
      'candidate',
    ];
    for (const token of forbidden) {
      expect(cli.stdout).not.toContain(token);
    }
  });

  it('writes a four-string-field key whose digest matches key.digest and stdout', () => {
    // Arrange
    const root = makeTempDir('seal-labels-schema-');
    const { keyPath, digestPath } = keyPaths(root);

    // Act
    const cli = runCli(['--root', root]);
    const raw = readFileSync(keyPath, 'utf8');
    const key = parseKeyFile(raw);

    // Assert: exactly four string fields.
    expect(Object.keys(key).sort()).toEqual(['labelA', 'labelB', 'nonce', 'sealedAtUtc']);
    for (const name of ['labelA', 'labelB', 'sealedAtUtc', 'nonce']) {
      expect(typeof key[name]).toBe('string');
    }
    expect(validateKey(key)).toBe(true);

    // Labels are distinct and cover both candidates.
    const labelA = stringField(key, 'labelA');
    const labelB = stringField(key, 'labelB');
    expect(labelA).not.toBe(labelB);
    expect([labelA, labelB].sort()).toEqual([...CANDIDATE_IDS].sort());

    // Nonce is at least 32 lowercase hex characters; timestamp is ISO-8601 UTC.
    expect(stringField(key, 'nonce')).toMatch(/^[0-9a-f]{32,}$/);
    const sealedAtUtc = stringField(key, 'sealedAtUtc');
    expect(sealedAtUtc.endsWith('Z')).toBe(true);
    expect(Number.isNaN(Date.parse(sealedAtUtc))).toBe(false);

    // The digest matches the exact key-file bytes and the printed digest.
    const expectedDigest = computeSha256(readFileSync(keyPath));
    expect(cli.stdout.trim()).toBe(expectedDigest);
    expect(readFileSync(digestPath, 'utf8').trim()).toBe(expectedDigest);
  });

  it('refuses to overwrite an existing sealed key and leaves it unchanged', () => {
    // Arrange
    const root = makeTempDir('seal-labels-overwrite-');
    const { keyPath, digestPath } = keyPaths(root);
    const first = runCli(['--root', root]);
    const keyBefore = readFileSync(keyPath, 'utf8');
    const digestBefore = readFileSync(digestPath, 'utf8');

    // Act
    const second = runCli(['--root', root]);

    // Assert
    expect(first.status).toBe(0);
    expect(second.status).toBe(1);
    expect(second.stderr).toContain('already exists');
    expect(second.stdout).toBe('');
    expect(readFileSync(keyPath, 'utf8')).toBe(keyBefore);
    expect(readFileSync(digestPath, 'utf8')).toBe(digestBefore);
  });
});

describe('seal-labels draw and validation', () => {
  it('both draw outcomes are reachable and swap the labels', () => {
    // Arrange
    const rootZero = makeTempDir('seal-labels-draw-0-');
    const rootOne = makeTempDir('seal-labels-draw-1-');

    // Act
    sealLabels({ root: rootZero, draw: 0 });
    sealLabels({ root: rootOne, draw: 1 });
    const keyZero = parseKeyFile(readFileSync(keyPaths(rootZero).keyPath, 'utf8'));
    const keyOne = parseKeyFile(readFileSync(keyPaths(rootOne).keyPath, 'utf8'));

    // Assert
    expect(stringField(keyZero, 'labelA')).toBe('candidate-a');
    expect(stringField(keyZero, 'labelB')).toBe('candidate-b');
    expect(stringField(keyOne, 'labelA')).toBe('candidate-b');
    expect(stringField(keyOne, 'labelB')).toBe('candidate-a');
  });

  it('drawLabelAssignment rejects a draw outside {0, 1}', () => {
    expect(() => drawLabelAssignment(2)).toThrow(RangeError);
    expect(() => drawLabelAssignment(-1)).toThrow(RangeError);
    expect(drawLabelAssignment(0)).toEqual({ labelA: 'candidate-a', labelB: 'candidate-b' });
    expect(drawLabelAssignment(1)).toEqual({ labelA: 'candidate-b', labelB: 'candidate-a' });
  });

  it('validateKey rejects malformed keys', () => {
    const valid = {
      labelA: 'candidate-a',
      labelB: 'candidate-b',
      sealedAtUtc: '2026-12-15T00:00:00.000Z',
      nonce: 'a'.repeat(64),
    };
    expect(validateKey(valid)).toBe(true);
    expect(validateKey({ ...valid, labelB: 'candidate-a' })).toBe(false);
    expect(validateKey({ ...valid, nonce: 'abc' })).toBe(false);
    expect(validateKey({ ...valid, nonce: 'A'.repeat(64) })).toBe(false);
    expect(validateKey({ ...valid, labelA: 'candidate-c' })).toBe(false);
    expect(validateKey({ ...valid, extra: 'x' })).toBe(false);
    expect(validateKey({ labelA: 'candidate-a', labelB: 'candidate-b' })).toBe(false);
    expect(validateKey(null)).toBe(false);
    expect(validateKey([])).toBe(false);
  });
});
