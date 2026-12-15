import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import {
  ALLOWLIST,
  DEFAULT_RUNTIME_DIR,
  DeliveryBoundaryError,
  ERROR_CODE_BOUNDARY,
  EXIT_BOUNDARY,
  EXIT_ERROR,
  EXIT_OK,
  applyManifest,
  buildManifest,
  formatReport,
  isPathInside,
  main,
  parseArgs,
  readWorldCheckout,
  runDelivery,
  validateManifest,
  validateRuntimeDir,
} from '../../scripts/deliver.mjs';
import type { ManifestEntry } from '../../scripts/deliver.mjs';

const SCRIPT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'scripts',
  'deliver.mjs',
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

function writeFixtureFile(root: string, rel: string, text: string): void {
  const file = join(root, ...rel.split('/'));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, 'utf8');
}

function listFilesRecursive(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const out: string[] = [];
  const walk = (current: string, prefix: string): void => {
    const entries = readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(join(current, entry.name), rel);
      } else {
        out.push(rel);
      }
    }
  };
  walk(dir, '');
  return out.sort();
}

/** Create a temporary source repository and an empty temporary world checkout. */
function createFixture(): { root: string; world: string } {
  const base = makeTempDir('deliver-test-');
  const root = join(base, 'repo');
  const world = join(base, 'world');
  mkdirSync(root, { recursive: true });
  mkdirSync(world, { recursive: true });
  writeFixtureFile(root, 'dist/core/index.js', 'export const core = 1;\n');
  writeFixtureFile(root, 'dist/spawn/entry.js', 'export const entry = 1;\n');
  writeFixtureFile(root, 'assets/logo.txt', 'logo\n');
  writeFixtureFile(root, 'src/secret.ts', 'export const secret = 1;\n');
  writeFixtureFile(root, 'tests/unit/x.test.ts', 'export {};\n');
  writeFixtureFile(root, 'WORKBENCH.md', '# bench\n');
  writeFixtureFile(root, 'scripts/deliver.mjs', '// placeholder\n');
  writeFixtureFile(root, 'discovery/notes.md', 'notes\n');
  return { root, world };
}

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [SCRIPT_PATH, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Assert that an action throws DeliveryBoundaryError with the E-DELIVERY-BOUNDARY code. */
function expectBoundaryError(action: () => void): void {
  let caught: unknown;
  try {
    action();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DeliveryBoundaryError);
  if (caught instanceof DeliveryBoundaryError) {
    expect(caught.code).toBe(ERROR_CODE_BOUNDARY);
  } else {
    throw new Error('expected a DeliveryBoundaryError');
  }
}

describe('manifest allowlist', () => {
  it('manifest contains only dist/** and assets/** entries', () => {
    // Arrange
    const { root, world } = createFixture();

    // Act
    const result = runDelivery({ root, world, runtimeDir: DEFAULT_RUNTIME_DIR });
    const sources = result.manifest.map((entry) => entry.source);

    // Assert
    expect(result.mode).toBe('dry-run');
    expect(sources).toEqual(['dist/core/index.js', 'dist/spawn/entry.js', 'assets/logo.txt']);
    for (const entry of result.manifest) {
      expect(entry.source).toMatch(/^(dist|assets)\//);
      expect(Object.keys(entry).sort()).toEqual(['destination', 'source']);
      const insideRuntime = isPathInside(join(world, 'dist'), entry.destination);
      const insideAssets = isPathInside(join(world, 'assets'), entry.destination);
      expect(insideRuntime || insideAssets).toBe(true);
    }
    const forbidden = ['src/', 'tests/', 'scripts/', 'discovery/', 'WORKBENCH'];
    for (const source of sources) {
      for (const prefix of forbidden) {
        expect(source.startsWith(prefix)).toBe(false);
      }
    }
    expect(ALLOWLIST).toEqual(['dist', 'assets']);
  });

  it('buildManifest skips an absent allowlisted root without failing', () => {
    // Arrange
    const { root, world } = createFixture();
    rmSync(join(root, 'assets'), { recursive: true, force: true });

    // Act
    const built = buildManifest({ root, world, runtimeDir: 'dist' });

    // Assert
    expect(built.skipped).toEqual(['assets']);
    expect(built.manifest.map((entry) => entry.source)).toEqual([
      'dist/core/index.js',
      'dist/spawn/entry.js',
    ]);
  });
});

describe('dry run', () => {
  it('dry run prints the manifest and writes nothing', () => {
    // Arrange
    const { root, world } = createFixture();

    // Act
    const cli = runCli(['--root', root, '--world', world]);
    const result = runDelivery({ root, world, apply: false });

    // Assert
    expect(cli.status).toBe(EXIT_OK);
    expect(cli.stdout).toContain('mode=dry-run');
    expect(cli.stdout).toContain(`world=${resolve(world)}`);
    expect(cli.stdout).toContain('runtimeDir=dist');
    expect(cli.stdout).toContain('manifest=3 entries');
    expect(cli.stdout).toContain('dist/core/index.js ->');
    expect(cli.stdout).toContain('assets/logo.txt ->');
    expect(cli.stdout).toContain('written=0');
    expect(result.written).toEqual([]);
    expect(listFilesRecursive(world)).toEqual([]);
  });

  it('--json dry run reports mode dry-run and an empty written list', () => {
    // Arrange
    const { root, world } = createFixture();

    // Act
    const cli = runCli(['--root', root, '--world', world, '--json']);
    const parsed: unknown = JSON.parse(cli.stdout);

    // Assert
    expect(cli.status).toBe(EXIT_OK);
    expect(parsed).toMatchObject({ mode: 'dry-run', runtimeDir: 'dist', written: [] });
    if (isRecord(parsed)) {
      expect(parsed.manifest).toHaveLength(3);
    } else {
      throw new Error('expected a JSON object');
    }
    expect(listFilesRecursive(world)).toEqual([]);
  });

  it('formatReport names the mode, the target paths and each manifest entry', () => {
    // Arrange
    const { root, world } = createFixture();
    const result = runDelivery({ root, world });

    // Act
    const report = formatReport(result);

    // Assert
    expect(report).toContain('mode=dry-run');
    expect(report).toContain(`world=${resolve(world)}`);
    expect(report).toContain('runtimeDir=dist');
    expect(report).toContain('dist/core/index.js ->');
    expect(report).toContain('written=0');
  });
});

describe('allowlist refusal', () => {
  it('validateManifest rejects a destination outside the runtime root', () => {
    // Arrange
    const { world } = createFixture();
    const context = { world, runtimeDir: 'dist' };
    const entries: ManifestEntry[] = [
      { source: 'dist/core/index.js', destination: join(world, 'outside.txt') },
    ];

    // Act + Assert
    expectBoundaryError(() => {
      validateManifest(entries, context);
    });
  });

  it('validateManifest rejects a traversal destination', () => {
    // Arrange
    const { world } = createFixture();
    const context = { world, runtimeDir: 'dist' };
    const entries: ManifestEntry[] = [
      { source: 'dist/core/index.js', destination: join(world, 'dist', '..', 'escape.js') },
    ];

    // Act + Assert
    expectBoundaryError(() => {
      validateManifest(entries, context);
    });
  });

  it('validateManifest rejects a source outside dist/** and assets/**', () => {
    // Arrange
    const { world } = createFixture();
    const context = { world, runtimeDir: 'dist' };
    const entries: ManifestEntry[] = [
      { source: 'src/secret.ts', destination: join(world, 'dist', 'secret.ts') },
    ];

    // Act + Assert
    expectBoundaryError(() => {
      validateManifest(entries, context);
    });
  });

  it('validateManifest rejects a cross-root mapping', () => {
    // Arrange
    const { world } = createFixture();
    const context = { world, runtimeDir: 'dist' };
    const entries: ManifestEntry[] = [
      { source: 'dist/core/index.js', destination: join(world, 'assets', 'core', 'index.js') },
    ];

    // Act + Assert
    expectBoundaryError(() => {
      validateManifest(entries, context);
    });
  });

  it('validateManifest rejects a source with a traversal segment', () => {
    // Arrange
    const { world } = createFixture();
    const context = { world, runtimeDir: 'dist' };
    const entries: ManifestEntry[] = [
      { source: 'dist/../src/secret.ts', destination: join(world, 'dist', 'secret.ts') },
    ];

    // Act + Assert
    expectBoundaryError(() => {
      validateManifest(entries, context);
    });
  });

  it('applyManifest aborts before writing any file when an entry is outside the allowlist', () => {
    // Arrange
    const { root, world } = createFixture();
    const entries: ManifestEntry[] = [
      { source: 'dist/core/index.js', destination: join(world, 'dist', 'core', 'index.js') },
      { source: 'dist/spawn/entry.js', destination: join(world, 'outside.txt') },
    ];

    // Act + Assert
    expectBoundaryError(() => {
      applyManifest(entries, { root, world, runtimeDir: 'dist' });
    });
    // The valid first entry must not have been written either.
    expect(listFilesRecursive(world)).toEqual([]);
  });

  it('CLI refuses a runtime dir that escapes the world checkout with exit 2 and writes nothing', () => {
    // Arrange
    const { root, world } = createFixture();

    // Act
    const cli = runCli(['--root', root, '--world', world, '--apply', '--runtime-dir', '../escape']);

    // Assert
    expect(cli.status).toBe(EXIT_BOUNDARY);
    expect(cli.stderr).toContain(ERROR_CODE_BOUNDARY);
    expect(listFilesRecursive(world)).toEqual([]);
  });

  it('CLI refuses a symlinked source entry with exit 2 and writes nothing', () => {
    // Arrange
    const { root, world } = createFixture();
    const outsideFile = join(root, 'outside.js');
    writeFileSync(outsideFile, 'outside\n', 'utf8');
    symlinkSync(outsideFile, join(root, 'dist', 'link.js'), 'file');

    // Act
    const cli = runCli(['--root', root, '--world', world, '--apply']);

    // Assert
    expect(cli.status).toBe(EXIT_BOUNDARY);
    expect(cli.stderr).toContain(ERROR_CODE_BOUNDARY);
    expect(listFilesRecursive(world)).toEqual([]);
  });

  it('validateRuntimeDir rejects traversal and multi-segment names', () => {
    // Arrange + Act + Assert
    expectBoundaryError(() => {
      validateRuntimeDir('../escape');
    });
    expectBoundaryError(() => {
      validateRuntimeDir('a/b');
    });
    expectBoundaryError(() => {
      validateRuntimeDir('..');
    });
    expect(validateRuntimeDir('dist')).toBe('dist');
  });
});

describe('apply', () => {
  it('--apply copies only allowlisted files and leaves unrelated world files untouched', () => {
    // Arrange
    const { root, world } = createFixture();
    writeFixtureFile(world, 'land/ground.js', 'ground\n');
    writeFixtureFile(world, 'world.yml', 'name: test\n');

    // Act
    const cli = runCli(['--root', root, '--world', world, '--apply', '--json']);
    const parsed: unknown = JSON.parse(cli.stdout);

    // Assert
    expect(cli.status).toBe(EXIT_OK);
    expect(readFileSync(join(world, 'dist', 'core', 'index.js'), 'utf8')).toBe(
      'export const core = 1;\n',
    );
    expect(readFileSync(join(world, 'dist', 'spawn', 'entry.js'), 'utf8')).toBe(
      'export const entry = 1;\n',
    );
    expect(readFileSync(join(world, 'assets', 'logo.txt'), 'utf8')).toBe('logo\n');
    expect(listFilesRecursive(world)).toEqual([
      'assets/logo.txt',
      'dist/core/index.js',
      'dist/spawn/entry.js',
      'land/ground.js',
      'world.yml',
    ]);
    expect(readFileSync(join(world, 'land', 'ground.js'), 'utf8')).toBe('ground\n');
    expect(readFileSync(join(world, 'world.yml'), 'utf8')).toBe('name: test\n');
    expect(parsed).toMatchObject({ mode: 'apply', runtimeDir: 'dist' });
    if (isRecord(parsed)) {
      expect(parsed.written).toHaveLength(3);
    } else {
      throw new Error('expected a JSON object');
    }
  });
});

describe('target resolution', () => {
  it('readWorldCheckout reads only the checkout field from spawn-target.json', () => {
    // Arrange
    const base = makeTempDir('deliver-target-');
    const targetFile = join(base, 'spawn-target.json');
    const checkout = join(base, 'world');
    writeFileSync(
      targetFile,
      JSON.stringify({ agent: 'a', owner: 'o', checkout, extra: 1 }),
      'utf8',
    );

    // Act
    const resolved = readWorldCheckout({ root: base, targetPath: targetFile });

    // Assert
    expect(resolved).toBe(resolve(checkout));
  });

  it('runDelivery without world uses the spawn-target.json checkout', () => {
    // Arrange
    const { root, world } = createFixture();
    writeFileSync(join(root, 'spawn-target.json'), JSON.stringify({ checkout: world }), 'utf8');

    // Act
    const result = runDelivery({ root });

    // Assert
    expect(result.world).toBe(resolve(world));
    expect(result.manifest).toHaveLength(3);
    expect(listFilesRecursive(world)).toEqual([]);
  });

  it('main returns EXIT_ERROR when spawn-target.json is missing', () => {
    // Arrange
    const { root } = createFixture();

    // Act
    const code = main(['--root', root]);

    // Assert
    expect(code).toBe(EXIT_ERROR);
  });

  it('parseArgs rejects an unknown argument', () => {
    // Arrange + Act + Assert
    expect(() => parseArgs(['--bogus'])).toThrow(/unknown argument/);
    expect(parseArgs(['--apply', '--json', '--world', 'w'])).toMatchObject({
      apply: true,
      json: true,
      world: 'w',
    });
  });
});

describe('source scan', () => {
  it('scripts/deliver.mjs contains no git invocation and no credential access', () => {
    // Arrange
    const source = readFileSync(SCRIPT_PATH, 'utf8');
    const lower = source.toLowerCase();

    // Act + Assert: no credential or environment terms.
    const forbiddenTerms = [
      'child_process',
      'process.env',
      'fetch(',
      'http://',
      'https://',
      'password',
      'credential',
      'token',
      'secret',
      'api_key',
      'apikey',
      'authorization',
    ];
    for (const term of forbiddenTerms) {
      expect(lower).not.toContain(term);
    }

    // No version-control command or subprocess call.
    expect(/\bgit\b/i.test(source)).toBe(false);
    expect(/\b(spawn|spawnSync|exec|execSync|execFile|execFileSync)\s*\(/.test(source)).toBe(false);

    // Imports are limited to the four allowed node: built-ins.
    const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((match) => match[1] ?? '');
    expect(imports.sort()).toEqual(['node:fs', 'node:path', 'node:process', 'node:url']);
  });
});
