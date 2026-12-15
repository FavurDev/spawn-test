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
  SEALED_KEY_FORMAT,
  computeSha256,
  decodeSealedKey,
  drawLabelAssignment,
  encodeSealedKey,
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

function decodeKeyFile(text: string): Record<string, unknown> {
  const decoded: unknown = decodeSealedKey(parseKeyFile(text));
  if (!isRecord(decoded)) {
    throw new Error('decoded key is not a JSON object');
  }
  return decoded;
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

  it('writes an opaque sealed-key-v1 envelope with no readable mapping and a matching digest', () => {
    // Arrange
    const root = makeTempDir('seal-labels-schema-');
    const { keyPath, digestPath } = keyPaths(root);

    // Act
    const cli = runCli(['--root', root]);
    const raw = readFileSync(keyPath, 'utf8');
    const envelope = parseKeyFile(raw);

    // Assert: the sealed key file text contains neither candidate identifier and
    // no readable mapping field.
    expect(raw).not.toContain('candidate-a');
    expect(raw).not.toContain('candidate-b');
    expect(raw).not.toContain('labelA');
    expect(raw).not.toContain('labelB');
    expect(raw).not.toContain('sealedAtUtc');
    expect(raw.toLowerCase()).not.toContain('candidate');

    // Assert: the envelope has exactly the format tag and the opaque payload.
    expect(Object.keys(envelope).sort()).toEqual(['format', 'sealed']);
    expect(envelope.format).toBe(SEALED_KEY_FORMAT);
    expect(typeof envelope.sealed).toBe('string');

    // Assert: decoding yields exactly four string fields.
    const key = decodeKeyFile(raw);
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

    // The digest matches the exact sealed-key-file bytes and the printed digest.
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
    const keyZero = decodeKeyFile(readFileSync(keyPaths(rootZero).keyPath, 'utf8'));
    const keyOne = decodeKeyFile(readFileSync(keyPaths(rootOne).keyPath, 'utf8'));

    // Assert
    expect(stringField(keyZero, 'labelA')).toBe('candidate-a');
    expect(stringField(keyZero, 'labelB')).toBe('candidate-b');
    expect(stringField(keyOne, 'labelA')).toBe('candidate-b');
    expect(stringField(keyOne, 'labelB')).toBe('candidate-a');
  });

  it('sealLabels honors injected draw, timestamp and nonce through the sealed envelope', () => {
    // Arrange
    const root = makeTempDir('seal-labels-injected-');
    const { keyPath, digestPath } = keyPaths(root);
    const nonceHex = 'b'.repeat(64);
    const now = '2026-12-15T12:00:00.000Z';

    // Act
    const result = sealLabels({ root, draw: 1, now, nonceHex });
    const raw = readFileSync(keyPath, 'utf8');
    const key = decodeKeyFile(raw);

    // Assert
    expect(raw).not.toContain('candidate-a');
    expect(raw).not.toContain('candidate-b');
    expect(stringField(key, 'labelA')).toBe('candidate-b');
    expect(stringField(key, 'labelB')).toBe('candidate-a');
    expect(stringField(key, 'sealedAtUtc')).toBe(now);
    expect(stringField(key, 'nonce')).toBe(nonceHex);
    expect(result.digest).toBe(computeSha256(readFileSync(keyPath)));
    expect(readFileSync(digestPath, 'utf8').trim()).toBe(result.digest);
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
    expect(validateKey({ ...valid, sealedAtUtc: '2026-12-15T00:00:00.000+02:00' })).toBe(false);
    expect(validateKey({ ...valid, sealedAtUtc: 'not-a-date' })).toBe(false);
    expect(validateKey({ labelA: 'candidate-a', labelB: 'candidate-b' })).toBe(false);
    expect(validateKey(null)).toBe(false);
    expect(validateKey([])).toBe(false);
  });

  it('encodeSealedKey and decodeSealedKey round-trip without exposing candidate names', () => {
    const key = {
      labelA: 'candidate-b',
      labelB: 'candidate-a',
      sealedAtUtc: '2026-12-15T00:00:00.000Z',
      nonce: 'c'.repeat(64),
    };
    const envelope = encodeSealedKey(key);
    const text = JSON.stringify(envelope);
    expect(envelope.format).toBe(SEALED_KEY_FORMAT);
    expect(text).not.toContain('candidate-a');
    expect(text).not.toContain('candidate-b');
    expect(decodeSealedKey(envelope)).toEqual(key);
  });

  it('decodeSealedKey rejects malformed envelopes', () => {
    const validKey = {
      labelA: 'candidate-a',
      labelB: 'candidate-b',
      sealedAtUtc: '2026-12-15T00:00:00.000Z',
      nonce: 'a'.repeat(64),
    };
    const validEnvelope = encodeSealedKey(validKey);
    const base64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');

    expect(() => decodeSealedKey(null)).toThrow();
    expect(() => decodeSealedKey([])).toThrow();
    expect(() => decodeSealedKey({})).toThrow();
    expect(() => decodeSealedKey({ ...validEnvelope, format: 'sealed-key-v2' })).toThrow();
    expect(() => decodeSealedKey({ ...validEnvelope, extra: 'x' })).toThrow();
    expect(() => decodeSealedKey({ format: SEALED_KEY_FORMAT, sealed: 'not base64!' })).toThrow();
    expect(() => decodeSealedKey({ format: SEALED_KEY_FORMAT, sealed: base64('not json') })).toThrow();
    expect(() =>
      decodeSealedKey({
        format: SEALED_KEY_FORMAT,
        sealed: base64(JSON.stringify({ labelA: 'candidate-a' })),
      }),
    ).toThrow();
  });
});
