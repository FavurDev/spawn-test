/**
 * Candidate import-boundary unit test (Sprint 2, Task 6): AC-4.
 *
 * Proves that both candidate module sets (`src/systems/candidate-a/*.ts` and
 * `src/systems/candidate-b/*.ts`) import only from the shared core barrel
 * (`../../core/index.js`), the systems barrel (`../index.js`) or their own
 * sibling modules (`./<name>.js`).
 *
 * Mirrors the guard pattern G-3 in `tests/unit/candidate-a-guard.test.ts`, but
 * keeps its helpers file-local. Pure, synchronous and headless: reads source
 * files from disk only. No mocks, no timers, no network.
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

/** Resolve src/systems/candidate-b from this test file's location (tests/unit/). */
const CANDIDATE_B_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'src',
  'systems',
  'candidate-b',
);

/** Specifiers that are always allowed: the core barrel and the systems barrel. */
const ALLOWED_EXACT = ['../../core/index.js', '../index.js'];

/** Secondary diagnostic fragments that must never appear in a specifier. */
const FORBIDDEN_FRAGMENTS = ['presentation', 'spawn', 'tests', 'discovery', 'scripts'];

/** Read every .ts file under `dir`, sorted by name, as utf8 text. */
function readSources(dir: string): { name: string; text: string }[] {
  const names = readdirSync(dir)
    .filter((name) => name.endsWith('.ts'))
    .sort();
  return names.map((name) => ({
    name,
    text: readFileSync(join(dir, name), 'utf8'),
  }));
}

/** Extract every module specifier from import and re-export statements. */
function importSpecifiers(text: string): string[] {
  const specifiers: string[] = [];
  const patterns = [/from\s+'([^']+)'/g, /import\s+'([^']+)'/g, /from\s+"([^"]+)"/g];
  for (const pattern of patterns) {
    let match = pattern.exec(text);
    while (match !== null) {
      const value = match[1];
      if (value !== undefined) {
        specifiers.push(value);
      }
      match = pattern.exec(text);
    }
  }
  return specifiers;
}

/** True when the specifier is the core barrel, the systems barrel or a sibling module. */
function isAllowedSpecifier(specifier: string): boolean {
  return ALLOWED_EXACT.includes(specifier) || /^\.\/[a-z0-9-]+\.js$/.test(specifier);
}

describe('candidate import boundary (I-1)', () => {
  it('I-1: every import in src/systems/candidate-a resolves to the core barrel, the systems barrel or a sibling candidate-a module', () => {
    // Arrange
    const sources = readSources(CANDIDATE_A_DIR);
    expect(sources.length).toBeGreaterThan(0);

    // Act + Assert
    for (const source of sources) {
      for (const specifier of importSpecifiers(source.text)) {
        expect(
          isAllowedSpecifier(specifier),
          `${source.name} imports unexpected module '${specifier}'`,
        ).toBe(true);
        for (const fragment of FORBIDDEN_FRAGMENTS) {
          expect(specifier, `${source.name} must not import ${fragment}`).not.toContain(fragment);
        }
      }
    }
  });
});

describe('candidate import boundary (I-2)', () => {
  it('I-2: every import in src/systems/candidate-b resolves to the core barrel, the systems barrel or a sibling candidate-b module', () => {
    // Arrange
    const sources = readSources(CANDIDATE_B_DIR);
    expect(sources.length).toBeGreaterThan(0);

    // Act + Assert
    for (const source of sources) {
      for (const specifier of importSpecifiers(source.text)) {
        expect(
          isAllowedSpecifier(specifier),
          `${source.name} imports unexpected module '${specifier}'`,
        ).toBe(true);
        for (const fragment of FORBIDDEN_FRAGMENTS) {
          expect(specifier, `${source.name} must not import ${fragment}`).not.toContain(fragment);
        }
      }
    }
  });
});

describe('candidate import boundary (I-3)', () => {
  it('I-3: neither candidate module set imports from presentation, spawn, tests, discovery, scripts, node builtins or a third-party package', () => {
    // Arrange
    const allSources = [...readSources(CANDIDATE_A_DIR), ...readSources(CANDIDATE_B_DIR)];
    expect(allSources.length).toBeGreaterThan(0);

    // Act + Assert
    for (const source of allSources) {
      for (const specifier of importSpecifiers(source.text)) {
        expect(specifier.startsWith('.'), `${source.name} must use a relative specifier, got '${specifier}'`).toBe(
          true,
        );
        expect(
          isAllowedSpecifier(specifier),
          `${source.name} imports unexpected module '${specifier}'`,
        ).toBe(true);
      }
    }
  });
});
