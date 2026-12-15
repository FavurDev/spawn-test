import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Resolve the src/core directory from this test file's location (tests/unit/).
 */
const CORE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'core');

/** Read every .ts file under src/core, returning its name and raw text. */
function readCoreSources(): { name: string; text: string }[] {
  const names = readdirSync(CORE_DIR)
    .filter((name) => name.endsWith('.ts'))
    .sort();
  return names.map((name) => ({
    name,
    text: readFileSync(join(CORE_DIR, name), 'utf8'),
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
  return ['Math' + '.random', 'Da' + 'te', 'perf' + 'ormance', 'set' + 'Timeout'];
}

/**
 * Strip block and line comments so the design-commitment scan inspects code
 * rather than prose. A JSDoc comment that quotes the architecture's own domain
 * model (e.g. "a single player intention" for `Action`) is not an encoded
 * genre, setting, camera, rule list or title.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

/** Extract the quoted string literals from a source fragment. */
function quotedLiterals(fragment: string): string[] {
  const literals: string[] = [];
  const pattern = /'([^']*)'/g;
  let match = pattern.exec(fragment);
  while (match !== null) {
    const value = match[1];
    if (value !== undefined) {
      literals.push(value);
    }
    match = pattern.exec(fragment);
  }
  return literals;
}

describe('determinism guard: src/core source scan', () => {
  it('no file in src/core references ambient clock, randomness or scheduling primitives', () => {
    // Arrange
    const sources = readCoreSources();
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

  it('no file in src/core encodes a genre, setting, camera, rule list or title', () => {
    // Arrange: scan code only; doc comments may quote the architecture's own
    // domain-model wording without committing to a design.
    const sources = readCoreSources().map((source) => ({
      name: source.name,
      code: stripComments(source.text),
    }));
    const designTokens = ['genre', 'camera', 'score', 'player', 'enemy', 'title', 'quest', 'dungeon'];

    // Act + Assert
    for (const source of sources) {
      for (const token of designTokens) {
        const pattern = new RegExp(`\\b${token}\\b`, 'i');
        expect(pattern.test(source.code), `${source.name} must not encode ${token}`).toBe(false);
      }
    }
  });

  it('the only action-kind literals present are noop, increment, resolve and reset', () => {
    // Arrange
    const rulesSource = readCoreSources().find((source) => source.name === 'rules.ts');
    expect(rulesSource).toBeDefined();
    if (rulesSource === undefined) {
      throw new Error('src/core/rules.ts was not found');
    }

    // Act: read the ACTION_KINDS declaration and the switch cases over action.kind.
    const declarationMatch = /ACTION_KINDS\s*=\s*\[([^\]]*)\]/.exec(rulesSource.text);
    expect(declarationMatch).not.toBeNull();
    const declared = quotedLiterals(declarationMatch?.[1] ?? '');

    const caseLiterals: string[] = [];
    const casePattern = /case\s+'([^']+)'/g;
    let caseMatch = casePattern.exec(rulesSource.text);
    while (caseMatch !== null) {
      const value = caseMatch[1];
      if (value !== undefined) {
        caseLiterals.push(value);
      }
      caseMatch = casePattern.exec(rulesSource.text);
    }

    // Assert
    expect(declared).toEqual(['noop', 'increment', 'resolve', 'reset']);
    const observed = [...new Set([...declared, ...caseLiterals])].sort();
    expect(observed).toEqual(['increment', 'noop', 'reset', 'resolve']);
  });
});
