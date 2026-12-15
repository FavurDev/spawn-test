import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { describeOutcome } from '../../src/presentation/cues.js';
import type { CueModel } from '../../src/presentation/cues.js';
import type { ScenePort } from '../../src/presentation/scene-port.js';
import { createInitialState, normalize } from '../../src/core/index.js';
import type {
  EntityId,
  EntityState,
  LogicalOutcome,
  Phase,
  PropValue,
  WorldState,
} from '../../src/core/index.js';

/** Resolve the src/presentation directory from this test file's location (tests/unit/). */
const PRESENTATION_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'presentation');

/** Overrides accepted by `stateWith`; omitted fields keep the initial-state defaults. */
interface StateOverrides {
  phase?: Phase;
  tick?: number;
  entities?: Record<EntityId, EntityState>;
  counters?: Record<string, number>;
  flags?: Record<string, boolean>;
}

/** Build a WorldState from `createInitialState(1)` with explicit overrides. */
function stateWith(overrides: StateOverrides = {}): WorldState {
  return { ...createInitialState(1), ...overrides };
}

/** Build one entity with the given id and props (kind is the neutral 'thing'). */
function entity(id: EntityId, props: Record<string, PropValue>): EntityState {
  return { id, kind: 'thing', props };
}

/** Deep-copy a value so a later comparison proves the original was not mutated. */
function snapshotOf<T>(value: T): T {
  return structuredClone(value);
}

/** One parsed import statement from a presentation source file. */
interface ImportStatement {
  specifier: string;
  typeOnly: boolean;
}

/** Extract the import statements of a source file (multiline imports included). */
function parseImports(source: string): ImportStatement[] {
  const statements: ImportStatement[] = [];
  const pattern = /^import\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;
  let match = pattern.exec(source);
  while (match !== null) {
    const typeKeyword = match[1];
    const specifier = match[2] ?? '';
    statements.push({ specifier, typeOnly: typeKeyword !== undefined });
    match = pattern.exec(source);
  }
  return statements;
}

/** Read every .ts file under src/presentation, returning its name and raw text. */
function readPresentationSources(): { name: string; text: string }[] {
  const names = readdirSync(PRESENTATION_DIR)
    .filter((name) => name.endsWith('.ts'))
    .sort();
  return names.map((name) => ({
    name,
    text: readFileSync(join(PRESENTATION_DIR, name), 'utf8'),
  }));
}

/** Bare Node builtin specifiers that presentation must not import. */
const NODE_BUILTINS = ['fs', 'path', 'os', 'crypto', 'child_process'];

describe('presentation: describeOutcome cue derivation', () => {
  it('describeOutcome returns a CueModel naming the changed subject and intensity without mutating state', () => {
    // Arrange
    const prev = stateWith({ entities: { e1: entity('e1', { value: 1 }) } });
    const next = stateWith({ entities: { e1: entity('e1', { value: 5 }) } });
    const outcome: LogicalOutcome = normalize(next);
    const prevBefore = snapshotOf(prev);
    const nextBefore = snapshotOf(next);
    const outcomeBefore = snapshotOf(outcome);

    // Act
    const cue = describeOutcome(prev, next, outcome);

    // Assert
    expect(cue.kind).toBe('entity-changed');
    expect(cue.subject).toBe('e1');
    expect(cue.intensity).toBe(1);
    expect(cue.label).toBeNull();
    expect(prev).toEqual(prevBefore);
    expect(next).toEqual(nextBefore);
    expect(outcome).toEqual(outcomeBefore);
  });

  it('describeOutcome reports a counter change with no subject', () => {
    // Arrange
    const prev = stateWith({ counters: { count: 0 } });
    const next = stateWith({ counters: { count: 3 } });
    const outcome = normalize(next);

    // Act
    const cue = describeOutcome(prev, next, outcome);

    // Assert
    expect(cue.kind).toBe('counter-changed');
    expect(cue.subject).toBeNull();
    expect(cue.intensity).toBe(1);
  });

  it('describeOutcome reports a flag change', () => {
    // Arrange
    const prev = stateWith({ flags: { done: false } });
    const next = stateWith({ flags: { done: true } });
    const outcome = normalize(next);

    // Act
    const cue = describeOutcome(prev, next, outcome);

    // Assert
    expect(cue.kind).toBe('flag-changed');
    expect(cue.subject).toBeNull();
    expect(cue.intensity).toBe(1);
  });

  it('describeOutcome reports no change for identical states', () => {
    // Arrange
    const prev = stateWith({ counters: { count: 1 } });
    const next = stateWith({ counters: { count: 1 } });
    const outcome = normalize(next);

    // Act
    const cue = describeOutcome(prev, next, outcome);

    // Assert
    expect(cue.kind).toBe('no-change');
    expect(cue.subject).toBeNull();
    expect(cue.intensity).toBe(0);
    expect(cue.label).toBeNull();
  });

  it('describeOutcome reports a phase change with intensity floor 1', () => {
    // Arrange
    const prev = stateWith({ phase: 'active' });
    const next = stateWith({ phase: 'resolved' });
    const outcome = normalize(next);

    // Act
    const cue = describeOutcome(prev, next, outcome);

    // Assert
    expect(cue.kind).toBe('phase-changed');
    expect(cue.intensity).toBe(1);
    expect(cue.subject).toBeNull();
  });

  it('describeOutcome picks the first changed entity id in code-unit order', () => {
    // Arrange
    const prev = stateWith({
      entities: {
        b: entity('b', { value: 1 }),
        a: entity('a', { value: 1 }),
      },
    });
    const next = stateWith({
      entities: {
        b: entity('b', { value: 2 }),
        a: entity('a', { value: 2 }),
      },
    });
    const outcome = normalize(next);

    // Act
    const cue = describeOutcome(prev, next, outcome);

    // Assert
    expect(cue.subject).toBe('a');
    expect(cue.intensity).toBe(2);
  });

  it('describeOutcome reports an added entity as the subject', () => {
    // Arrange
    const prev = stateWith({ entities: {} });
    const next = stateWith({ entities: { e9: entity('e9', { value: 1 }) } });
    const outcome = normalize(next);

    // Act
    const cue = describeOutcome(prev, next, outcome);

    // Assert
    expect(cue.kind).toBe('entity-changed');
    expect(cue.subject).toBe('e9');
    expect(cue.intensity).toBe(1);
  });
});

describe('presentation: ScenePort contract', () => {
  it('a ScenePort implementation receives a CueModel through present', () => {
    // Arrange
    const received: CueModel[] = [];
    const port: ScenePort = {
      present: (cue) => {
        received.push(cue);
      },
    };
    const prev = stateWith({ entities: { e1: entity('e1', { value: 1 }) } });
    const next = stateWith({ entities: { e1: entity('e1', { value: 5 }) } });
    const cue = describeOutcome(prev, next, normalize(next));

    // Act
    port.present(cue);

    // Assert
    expect(received).toEqual([cue]);
    expect(Object.keys(received[0] ?? {}).sort()).toEqual(['intensity', 'kind', 'label', 'subject']);
  });
});

describe('presentation: import boundary guard', () => {
  it('src/presentation imports no engine module and no runtime core value', () => {
    // Arrange
    const sources = readPresentationSources();
    expect(sources.length).toBeGreaterThan(0);
    const names = sources.map((source) => source.name);
    expect(names).toContain('cues.ts');
    expect(names).toContain('scene-port.ts');

    // Act + Assert
    for (const source of sources) {
      expect(/from\s+['"][^'"]*spawn[^'"]*['"]/.test(source.text), `${source.name} must not import spawn`).toBe(
        false,
      );
      const imports = parseImports(source.text);
      for (const statement of imports) {
        const specifier = statement.specifier;
        expect(specifier.includes('spawn'), `${source.name} must not import ${specifier}`).toBe(false);
        const isNodeBuiltin =
          specifier.startsWith('node:') || NODE_BUILTINS.includes(specifier);
        expect(isNodeBuiltin, `${source.name} must not import Node builtin ${specifier}`).toBe(false);
        if (specifier.endsWith('core/index.js')) {
          expect(statement.typeOnly, `${source.name} must type-only import ${specifier}`).toBe(true);
        }
      }
    }
  });
});
