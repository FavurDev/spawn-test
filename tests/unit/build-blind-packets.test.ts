import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  PacketHygieneError,
  buildPacket,
  extractCueKinds,
  main,
  neutralize,
  rewriteReferences,
  scanPacket,
  stripComments,
} from '../../scripts/build-blind-packets.mjs';
import { REVIEWS_DIR, sealLabels } from '../../scripts/seal-labels.mjs';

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

function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

function candidateAFiles(root: string): void {
  writeText(
    join(root, 'src', 'systems', 'candidate-a', 'constants.ts'),
    [
      "export const CANDIDATE_A_CUE_KINDS = ['counter-changed', 'no-change'] as const;",
      "export const CANDIDATE_A_SYSTEM_ID = 'candidate-a';",
      '',
    ].join('\n'),
  );
  writeText(
    join(root, 'src', 'systems', 'candidate-a', 'index.ts'),
    [
      "import { step } from '../../core/index.js';",
      "import { CANDIDATE_A_SYSTEM_ID } from './constants.js';",
      '// candidate A authoring note',
      'export const candidateAEntry = { id: CANDIDATE_A_SYSTEM_ID, step };',
      '',
    ].join('\n'),
  );
  writeText(
    join(root, 'discovery', 'replays', 'candidate-a-001.json'),
    `${JSON.stringify(
      {
        id: 'candidate-a-001',
        schemaVersion: 1,
        seed: 7,
        start: { count: 0 },
        trace: [],
        expected: { count: 0 },
        notes: 'authoring note',
      },
      null,
      2,
    )}\n`,
  );
}

function candidateBFiles(root: string): void {
  writeText(
    join(root, 'src', 'systems', 'candidate-b', 'constants.ts'),
    [
      'export const CANDIDATE_B_CUE_KINDS = ["phase-changed", "no-change"];',
      "export const CANDIDATE_B_MODULE_ID = 'candidate-b-lifecycle';",
      '',
    ].join('\n'),
  );
  writeText(
    join(root, 'src', 'systems', 'candidate-b', 'index.ts'),
    [
      "import { step } from '../../core/index.js';",
      "import { CANDIDATE_B_MODULE_ID } from './constants.js';",
      'export const candidateBEntry = { id: CANDIDATE_B_MODULE_ID, step };',
      '',
    ].join('\n'),
  );
  writeText(
    join(root, 'discovery', 'replays', 'candidate-b-001.json'),
    `${JSON.stringify(
      {
        id: 'candidate-b-001',
        schemaVersion: 1,
        seed: 7,
        start: { phase: 'open' },
        trace: [],
        expected: { phase: 'open' },
        notes: 'authoring note',
      },
      null,
      2,
    )}\n`,
  );
}

describe('stripComments', () => {
  it('strips line and block comments but keeps // inside string literals', () => {
    const source = [
      "const url = 'https://example.test/a//b';",
      '// full-line comment',
      'const x = 1; /* inline block */',
      '/* multi',
      '   line */',
      'const y = 2;',
    ].join('\n');
    const out = stripComments(source);
    expect(out).toContain("const url = 'https://example.test/a//b';");
    expect(out).not.toContain('full-line comment');
    expect(out).not.toContain('inline block');
    expect(out).not.toContain('multi');
    expect(out).toContain('const x = 1;');
    expect(out).toContain('const y = 2;');
  });
});

describe('neutralize', () => {
  it('replaces every candidate identifier token form with the assigned label token', () => {
    const source = [
      'CANDIDATE_A CandidateA candidateA candidate-a "Candidate A" "candidate A"',
    ].join(' ');
    const out = neutralize(source, 'B');
    expect(out).not.toMatch(/candidate/i);
    expect(out).toContain('LABEL_B');
    expect(out).toContain('LabelB');
    expect(out).toContain('labelB');
    expect(out).toContain('label-b');
    expect(out).toContain('Label B');
    expect(out).toContain('label B');
  });

  it('throws when both candidate identifier families are present', () => {
    expect(() => neutralize("const a = 'candidate-a'; const b = 'candidate-b';", 'A')).toThrow(
      /ambiguous/,
    );
    expect(() => neutralize('CANDIDATE_A and CANDIDATE_B', 'A')).toThrow(/ambiguous/);
  });
});

describe('rewriteReferences', () => {
  it('rewrites escaping relative imports by POSIX normalization and keeps ./ imports', () => {
    const source = [
      "import { step } from '../../core/index.js';",
      "import type { SystemModule } from '../index.js';",
      "import { x } from '../other/thing.js';",
      "import { y } from './constants.js';",
      "const fixture = 'discovery/replays/candidate-b-001.json';",
    ].join('\n');
    const out = rewriteReferences(source);
    expect(out).toContain("from 'src/core/index.js'");
    expect(out).toContain("from 'src/systems/index.js'");
    expect(out).toContain("from 'src/systems/other/thing.js'");
    expect(out).toContain("from './constants.js'");
    expect(out).toContain("'fixture.json'");
    expect(out).not.toContain('candidate-b-001');
  });
});

describe('extractCueKinds', () => {
  it('accepts single- and double-quoted cue kind literals', () => {
    expect(
      extractCueKinds("export const CANDIDATE_A_CUE_KINDS = ['counter-changed', 'no-change'];", 'candidate-a'),
    ).toEqual(['counter-changed', 'no-change']);
    expect(
      extractCueKinds('export const CANDIDATE_B_CUE_KINDS = ["phase-changed", "no-change"];', 'candidate-b'),
    ).toEqual(['phase-changed', 'no-change']);
  });

  it('throws when the cue vocabulary declaration is missing', () => {
    expect(() => extractCueKinds('export const OTHER = 1;', 'candidate-a')).toThrow(
      /cue vocabulary not found/,
    );
  });
});

describe('scanPacket', () => {
  it('throws PacketHygieneError on a residual candidate token or forbidden field', () => {
    const dir = makeTempDir('packet-scan-');
    writeText(join(dir, 'modules', 'index.ts'), "export const id = 'candidate-a';\n");
    expect(() => scanPacket(dir, 'A')).toThrow(PacketHygieneError);

    const dir2 = makeTempDir('packet-scan-');
    writeText(join(dir2, 'fixture.json'), JSON.stringify({ id: 'label-a-001', notes: 'x' }));
    expect(() => scanPacket(dir2, 'A')).toThrow(PacketHygieneError);

    const dir3 = makeTempDir('packet-scan-');
    writeText(join(dir3, 'fixture.json'), JSON.stringify({ id: 'label-a-001' }));
    expect(scanPacket(dir3, 'A')).toEqual(['fixture.json']);
  });
});

describe('buildPacket', () => {
  it('builds a clean labelled packet with neutralized modules and no notes', () => {
    const root = makeTempDir('packet-build-');
    candidateAFiles(root);

    const result = buildPacket({ root, label: 'A', candidateId: 'candidate-a' });
    expect(result.moduleFiles).toBe(2);
    expect(result.files).toEqual([
      'cue-vocabulary.json',
      'fixture.json',
      'module-set.json',
      'modules/constants.ts',
      'modules/index.ts',
    ]);

    const fixture: unknown = JSON.parse(readFileSync(join(result.packetDir, 'fixture.json'), 'utf8'));
    expect(fixture).toEqual({
      id: 'label-a-001',
      schemaVersion: 1,
      seed: 7,
      start: { count: 0 },
      trace: [],
      expected: { count: 0 },
    });

    const vocabulary: unknown = JSON.parse(
      readFileSync(join(result.packetDir, 'cue-vocabulary.json'), 'utf8'),
    );
    expect(vocabulary).toMatchObject({ cueKinds: ['counter-changed', 'no-change'] });

    const indexModule = readFileSync(join(result.packetDir, 'modules', 'index.ts'), 'utf8');
    expect(indexModule).toContain("from 'src/core/index.js'");
    expect(indexModule).toContain("from './constants.js'");
    expect(indexModule).toContain('LABEL_A');
    expect(indexModule).not.toMatch(/candidate/i);
    expect(indexModule).not.toContain('authoring note');
  });
});

describe('build-blind-packets CLI', () => {
  it('decodes the sealed envelope and builds both packets without naming a candidate', () => {
    const root = makeTempDir('packet-cli-');
    candidateAFiles(root);
    candidateBFiles(root);
    sealLabels({ root, draw: 1, now: '2026-12-15T12:00:00.000Z', nonceHex: 'e'.repeat(64) });

    const status = main(['--root', root]);
    expect(status).toBe(0);

    const reviewsDir = join(root, ...REVIEWS_DIR.split('/'));
    for (const label of ['A', 'B']) {
      const packetDir = join(reviewsDir, `label-${label}`);
      const moduleSet: unknown = JSON.parse(
        readFileSync(join(packetDir, 'module-set.json'), 'utf8'),
      );
      expect(moduleSet).toMatchObject({ packet: `label-${label}`, entry: 'index.ts' });
      const indexModule = readFileSync(join(packetDir, 'modules', 'index.ts'), 'utf8');
      expect(indexModule).not.toMatch(/candidate/i);
    }

    // draw = 1: label A is candidate-b (phase-changed), label B is candidate-a (counter-changed).
    const vocabA: unknown = JSON.parse(
      readFileSync(join(reviewsDir, 'label-A', 'cue-vocabulary.json'), 'utf8'),
    );
    const vocabB: unknown = JSON.parse(
      readFileSync(join(reviewsDir, 'label-B', 'cue-vocabulary.json'), 'utf8'),
    );
    expect(vocabA).toMatchObject({ cueKinds: ['phase-changed', 'no-change'] });
    expect(vocabB).toMatchObject({ cueKinds: ['counter-changed', 'no-change'] });
  });
});
