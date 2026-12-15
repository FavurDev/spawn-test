/**
 * Candidate A source-scan guard (Sprint 2, Task 3): AC-6 (no ambient time or
 * randomness) and AC-7 (no genre, setting, camera, rule list or title), plus
 * the import-direction check for `src/systems/candidate-a/**`.
 *
 * Mirrors `tests/unit/determinism-guard.test.ts`: the ambient tokens are built
 * from fragments so this test file itself does not contain them contiguously,
 * and comments are stripped before the design-token scan so a doc comment that
 * quotes architecture wording is not treated as an encoded design.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** Resolve src/systems/candidate-a from this test file's location (tests/unit/). */
const CANDIDATE_A_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'src',
  'systems',
  'candidate-a',
);

/** Read every .ts file under src/systems/candidate-a, sorted by name. */
function readCandidateASources(): { name: string; text: string }[] {
  const names = readdirSync(CANDIDATE_A_DIR)
    .filter((name) => name.endsWith('.ts'))
    .sort();
  return names.map((name) => ({
    name,
    text: readFileSync(join(CANDIDATE_A_DIR, name), 'utf8'),
  }));
}

/** Escape a literal token for use inside a RegExp. */
function escapeRegExp(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build the forbidden ambient-primitive tokens from fragments so this test file
 * itself does not contain the literal tokens contiguously.
 */
function forbiddenAmbientTokens(): string[] {
  return [
    'Math' + '.random',
    'Da' + 'te',
    'perf' + 'ormance',
    'set' + 'Timeout',
    'set' + 'Interval',
    'set' + 'Immediate',
  ];
}

/** Strip block and line comments so the design-commitment scan inspects code. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

/** Extract every module specifier from import statements in a source file. */
function importSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const patterns = [/from\s+'([^']+)'/g, /import\s+'([^']+)'/g, /from\s+"([^"]+)"/g];
  for (const pattern of patterns) {
    let match = pattern.exec(source);
    while (match !== null) {
      const value = match[1];
      if (value !== undefined) {
        specifiers.push(value);
      }
      match = pattern.exec(source);
    }
  }
  return specifiers;
}

describe('candidate A guard: ambient primitives (G-1)', () => {
  it('G-1: no file in src/systems/candidate-a references ambient clock, randomness or scheduling primitives', () => {
    // Arrange
    const sources = readCandidateASources();
    const tokens = forbiddenAmbientTokens();
    expect(sources.length).toBeGreaterThan(0);

    // Act + Assert
    for (const source of sources) {
      for (const token of tokens) {
        const pattern = new RegExp(`\\b${escapeRegExp(token)}\\b`);
        expect(pattern.test(source.text), `${source.name} must not reference ${token}`).toBe(false);
      }
    }
  });
});

describe('candidate A guard: design commitments (G-2)', () => {
  it('G-2: no file in src/systems/candidate-a encodes a genre, setting, camera, rule list or title', () => {
    // Arrange: scan code only; doc comments may quote architecture wording.
    const sources = readCandidateASources().map((source) => ({
      name: source.name,
      code: stripComments(source.text),
    }));
    const designTokens = ['genre', 'camera', 'score', 'player', 'enemy', 'title', 'quest', 'dungeon'];
    expect(sources.length).toBeGreaterThan(0);

    // Act + Assert
    for (const source of sources) {
      for (const token of designTokens) {
        const pattern = new RegExp(`\\b${token}\\b`, 'i');
        expect(pattern.test(source.code), `${source.name} must not encode ${token}`).toBe(false);
      }
    }
  });
});

describe('candidate A guard: import direction (G-3)', () => {
  it('G-3: every import in src/systems/candidate-a resolves to the core barrel or a sibling candidate-a module', () => {
    // Arrange
    const sources = readCandidateASources();
    const forbiddenFragments = ['presentation', 'spawn', 'tests', 'discovery', 'scripts'];
    expect(sources.length).toBeGreaterThan(0);

    // Act + Assert
    for (const source of sources) {
      const specifiers = importSpecifiers(source.text);
      for (const specifier of specifiers) {
        const isCoreBarrel = specifier === '../../core/index.js';
        const isSystemsBarrel = specifier === '../index.js';
        const isSibling = /^\.\/[a-z0-9-]+\.js$/.test(specifier);
        expect(
          isCoreBarrel || isSystemsBarrel || isSibling,
          `${source.name} imports unexpected module '${specifier}'`,
        ).toBe(true);
        for (const fragment of forbiddenFragments) {
          expect(specifier, `${source.name} must not import ${fragment}`).not.toContain(fragment);
        }
      }
    }
  });
});
