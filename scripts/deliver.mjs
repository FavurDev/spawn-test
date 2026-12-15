#!/usr/bin/env node
/**
 * Delivery Boundary — allowlisted copy of dist/** and assets/** into the world checkout.
 *
 * Dry run by default: prints the manifest of { source, destination } pairs and the target
 * paths, and writes nothing. Pass --apply to copy. Every destination is validated against
 * the allowlist before a single file is written; any entry that resolves outside the
 * world checkout's runtime root (<world>/<runtime-dir>/**) or asset root (<world>/assets/**)
 * aborts with E-DELIVERY-BOUNDARY and a non-zero exit code.
 *
 * The world checkout path is read from spawn-target.json (the `checkout` field only) unless
 * --world is passed. The world runtime directory defaults to `dist` (observed in
 * WORKBENCH.md: dist/spawn.js, dist/state.js) and can be overridden with --runtime-dir.
 *
 * This script performs no subprocess execution, no network access, no environment reads and
 * no version-control operations. It copies files and creates directories only inside the
 * validated runtime and asset roots.
 *
 * Usage:
 *   node scripts/deliver.mjs [--apply] [--json] [--world <path>] [--root <path>]
 *                            [--target <path>] [--runtime-dir <name>]
 */
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Source roots that may cross the boundary (architecture DELIVERY_ALLOWLIST). */
export const ALLOWLIST = Object.freeze(['dist', 'assets']);

/** World runtime directory observed in WORKBENCH.md (dist/spawn.js, dist/state.js). */
export const DEFAULT_RUNTIME_DIR = 'dist';

const TARGET_FILE_NAME = 'spawn-target.json';

/** Architecture error code for a path outside the allowlist. */
export const ERROR_CODE_BOUNDARY = 'E-DELIVERY-BOUNDARY';

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_BOUNDARY = 2;

const USAGE = [
  'Usage: node scripts/deliver.mjs [options]',
  '',
  'Options:',
  '  --apply              copy the allowlisted files (default: dry run, writes nothing)',
  '  --json               print the report as one JSON object',
  '  --world <path>       world checkout path (default: checkout field of spawn-target.json)',
  '  --root <path>        source repository root (default: parent of scripts/)',
  '  --target <path>      alternate spawn-target.json path',
  '  --runtime-dir <name> world runtime directory name (default: dist)',
  '  --help, -h           print this help',
  '',
  'Allowlist: dist/**, assets/**',
].join('\n');

/** Raised when a manifest entry resolves outside the allowlist. */
export class DeliveryBoundaryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DeliveryBoundaryError';
    this.code = ERROR_CODE_BOUNDARY;
  }
}

/** Resolve the source repository root from this script's location (scripts/..). */
export function resolveRepoRoot() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/** True when `child` resolves strictly inside `parent`. */
export function isPathInside(parent, child) {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Validate the runtime directory name: a single safe relative path segment. */
export function validateRuntimeDir(runtimeDir) {
  if (typeof runtimeDir !== 'string' || runtimeDir.length === 0) {
    throw new DeliveryBoundaryError('runtime directory name must be a non-empty string');
  }
  if (runtimeDir === '.' || runtimeDir === '..') {
    throw new DeliveryBoundaryError(`runtime directory name is not allowed: ${runtimeDir}`);
  }
  if (
    runtimeDir.includes('/') ||
    runtimeDir.includes('\\') ||
    runtimeDir.includes(':') ||
    runtimeDir.includes('\0')
  ) {
    throw new DeliveryBoundaryError(
      `runtime directory name must be a single path segment: ${runtimeDir}`,
    );
  }
  if (isAbsolute(runtimeDir)) {
    throw new DeliveryBoundaryError(`runtime directory name must be relative: ${runtimeDir}`);
  }
  return runtimeDir;
}

/**
 * Assert that one manifest entry is inside the allowlist:
 *  - source is a relative POSIX path under dist/ or assets/ with no traversal segments;
 *  - destination is absolute, inside the world checkout, inside the matching allowed root
 *    (<world>/<runtime-dir> for dist/**, <world>/assets for assets/**), and keeps the same
 *    relative path as the source.
 */
export function assertAllowedDestination(entry, context) {
  if (
    entry === null ||
    typeof entry !== 'object' ||
    typeof entry.source !== 'string' ||
    typeof entry.destination !== 'string'
  ) {
    throw new DeliveryBoundaryError(
      'malformed manifest entry: expected { source, destination } strings',
    );
  }
  const world = resolve(context.world);
  const runtimeDir = validateRuntimeDir(context.runtimeDir);
  const source = entry.source.replaceAll('\\', '/');
  const segments = source.split('/');
  if (source.startsWith('/') || segments.includes('..') || segments.includes('.')) {
    throw new DeliveryBoundaryError(`source escapes the allowlist: ${entry.source}`);
  }
  const rootName = segments[0];
  if (rootName === undefined || !ALLOWLIST.includes(rootName)) {
    throw new DeliveryBoundaryError(
      `source is not in the allowlist (dist/**, assets/**): ${entry.source}`,
    );
  }
  const relSource = segments.slice(1).join('/');
  if (relSource.length === 0) {
    throw new DeliveryBoundaryError(`source names no file under ${rootName}/: ${entry.source}`);
  }
  const allowedRoot = rootName === 'dist' ? resolve(world, runtimeDir) : resolve(world, 'assets');
  if (!isPathInside(world, allowedRoot)) {
    throw new DeliveryBoundaryError(`allowed root escapes the world checkout: ${allowedRoot}`);
  }
  if (!isAbsolute(entry.destination)) {
    throw new DeliveryBoundaryError(`destination must be absolute: ${entry.destination}`);
  }
  const dest = resolve(entry.destination);
  if (!isPathInside(world, dest)) {
    throw new DeliveryBoundaryError(`destination escapes the world checkout: ${entry.destination}`);
  }
  if (!isPathInside(allowedRoot, dest)) {
    throw new DeliveryBoundaryError(
      `destination resolves outside the allowlist root ${allowedRoot}: ${entry.destination}`,
    );
  }
  const relDest = relative(allowedRoot, dest).replaceAll('\\', '/');
  if (relDest !== relSource) {
    throw new DeliveryBoundaryError(
      `destination does not match the source mapping (${relSource} -> ${relDest}): ${entry.destination}`,
    );
  }
}

/** Validate every manifest entry and reject duplicate destinations. */
export function validateManifest(entries, context) {
  const seen = new Set();
  for (const entry of entries) {
    assertAllowedDestination(entry, context);
    const dest = resolve(entry.destination);
    if (seen.has(dest)) {
      throw new DeliveryBoundaryError(`duplicate destination in manifest: ${entry.destination}`);
    }
    seen.add(dest);
  }
}

/** Walk a source directory deterministically, refusing symlinks and non-file entries. */
function walkFiles(dir, prefix, out) {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isSymbolicLink()) {
      throw new DeliveryBoundaryError(`symlink refused in source tree: ${rel}`);
    }
    if (entry.isDirectory()) {
      walkFiles(join(dir, entry.name), rel, out);
    } else if (entry.isFile()) {
      out.push(rel);
    } else {
      throw new DeliveryBoundaryError(`unsupported entry type in source tree: ${rel}`);
    }
  }
}

/** Read the world checkout path from spawn-target.json (the `checkout` field only). */
export function readWorldCheckout(options) {
  const file = options.targetPath
    ? resolve(options.targetPath)
    : resolve(options.root, TARGET_FILE_NAME);
  if (!existsSync(file)) {
    throw new Error(`spawn-target.json not found at ${file}; pass --world <path>`);
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error(`spawn-target.json is not valid JSON: ${file}`);
  }
  const checkout =
    parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed.checkout
      : undefined;
  if (typeof checkout !== 'string' || checkout.trim() === '') {
    throw new Error(`spawn-target.json has no checkout path; pass --world <path>`);
  }
  return resolve(checkout);
}

/** Build the allowlisted manifest for the given repository root and world checkout. */
export function buildManifest(options) {
  const root = resolve(options.root);
  const world = resolve(options.world);
  const runtimeDir = validateRuntimeDir(options.runtimeDir);
  if (!existsSync(world) || !statSync(world).isDirectory()) {
    throw new Error(`world checkout directory not found: ${world}`);
  }
  const runtimeRoot = resolve(world, runtimeDir);
  const assetsRoot = resolve(world, 'assets');
  const manifest = [];
  const skipped = [];
  for (const rootName of ALLOWLIST) {
    const sourceDir = resolve(root, rootName);
    if (!existsSync(sourceDir)) {
      skipped.push(rootName);
      continue;
    }
    if (!statSync(sourceDir).isDirectory()) {
      throw new Error(`${rootName} is not a directory: ${sourceDir}`);
    }
    const relFiles = [];
    walkFiles(sourceDir, '', relFiles);
    for (const rel of relFiles) {
      const source = `${rootName}/${rel}`;
      const destination = resolve(rootName === 'dist' ? runtimeRoot : assetsRoot, rel);
      manifest.push({ source, destination });
    }
  }
  validateManifest(manifest, { world, runtimeDir });
  return { world, runtimeDir, manifest, skipped };
}

/** Refuse any existing symlink component in a destination path (from the allowed root down). */
function assertNoSymlinkComponents(allowedRoot, destination) {
  const rel = relative(allowedRoot, destination);
  const segments = rel.split(sep).filter((segment) => segment.length > 0);
  let current = allowedRoot;
  if (existsSync(current) && lstatSync(current).isSymbolicLink()) {
    throw new DeliveryBoundaryError(`symlink refused in destination path: ${current}`);
  }
  for (const segment of segments) {
    current = join(current, segment);
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) {
      throw new DeliveryBoundaryError(`symlink refused in destination path: ${current}`);
    }
  }
}

/**
 * Copy the manifest. Every entry and every existing destination component is validated
 * before the first directory is created or the first file is copied.
 */
export function applyManifest(entries, context) {
  const root = resolve(context.root);
  const world = resolve(context.world);
  const runtimeDir = validateRuntimeDir(context.runtimeDir);
  validateManifest(entries, { world, runtimeDir });
  for (const entry of entries) {
    const rootName = entry.source.replaceAll('\\', '/').split('/')[0];
    const allowedRoot = rootName === 'dist' ? resolve(world, runtimeDir) : resolve(world, 'assets');
    assertNoSymlinkComponents(allowedRoot, resolve(entry.destination));
    const sourceAbs = resolve(root, entry.source);
    if (!existsSync(sourceAbs) || !statSync(sourceAbs).isFile()) {
      throw new Error(`manifest source missing: ${entry.source}`);
    }
    if (existsSync(entry.destination) && lstatSync(entry.destination).isDirectory()) {
      throw new Error(`destination is a directory: ${entry.destination}`);
    }
  }
  const copied = [];
  for (const entry of entries) {
    mkdirSync(dirname(entry.destination), { recursive: true });
    copyFileSync(resolve(root, entry.source), entry.destination);
    copied.push({ source: entry.source, destination: entry.destination });
  }
  return copied;
}

/** Run the delivery: dry run by default, copy only when options.apply === true. */
export function runDelivery(options = {}) {
  const root = resolve(options.root ?? resolveRepoRoot());
  const runtimeDir = validateRuntimeDir(options.runtimeDir ?? DEFAULT_RUNTIME_DIR);
  const world = options.world
    ? resolve(options.world)
    : readWorldCheckout({ root, targetPath: options.targetPath ?? null });
  const built = buildManifest({ root, world, runtimeDir });
  const written =
    options.apply === true ? applyManifest(built.manifest, { root, world, runtimeDir }) : [];
  return {
    mode: options.apply === true ? 'apply' : 'dry-run',
    world,
    runtimeDir,
    manifest: built.manifest,
    skipped: built.skipped,
    written,
  };
}

/** Parse CLI arguments into an options object. */
export function parseArgs(argv) {
  const result = {
    apply: false,
    json: false,
    help: false,
    root: null,
    world: null,
    targetPath: null,
    runtimeDir: null,
  };
  let index = 0;
  while (index < argv.length) {
    const arg = argv[index];
    if (arg === '--apply') {
      result.apply = true;
    } else if (arg === '--json') {
      result.json = true;
    } else if (arg === '--help' || arg === '-h') {
      result.help = true;
    } else {
      const eq = arg.indexOf('=');
      const flag = eq === -1 ? arg : arg.slice(0, eq);
      const inline = eq === -1 ? null : arg.slice(eq + 1);
      const key =
        flag === '--root'
          ? 'root'
          : flag === '--world'
            ? 'world'
            : flag === '--target'
              ? 'targetPath'
              : flag === '--runtime-dir'
                ? 'runtimeDir'
                : null;
      if (key === null) {
        throw new Error(`unknown argument: ${arg}`);
      }
      let value = inline;
      if (value === null) {
        index += 1;
        value = argv[index];
      }
      if (value === undefined || value === '') {
        throw new Error(`missing value for ${flag}`);
      }
      result[key] = value;
    }
    index += 1;
  }
  return result;
}

/** Human-readable report: mode, target paths, manifest entries, skipped roots, written count. */
export function formatReport(result) {
  const lines = [];
  lines.push(
    `deliver: mode=${result.mode}${result.mode === 'dry-run' ? ' (no files written; pass --apply to copy)' : ''}`,
  );
  lines.push(`deliver: world=${result.world}`);
  lines.push(`deliver: runtimeDir=${result.runtimeDir}`);
  lines.push(`deliver: manifest=${result.manifest.length} entries`);
  for (const entry of result.manifest) {
    lines.push(`  ${entry.source} -> ${entry.destination}`);
  }
  lines.push(`deliver: skipped=${result.skipped.length > 0 ? result.skipped.join(',') : 'none'}`);
  lines.push(
    `deliver: written=${result.written.length}${result.mode === 'dry-run' ? ` (would copy ${result.manifest.length})` : ''}`,
  );
  return lines.join('\n');
}

/** CLI entry: returns the process exit code. */
export function main(argv) {
  try {
    const args = parseArgs(argv);
    if (args.help) {
      process.stdout.write(`${USAGE}\n`);
      return EXIT_OK;
    }
    const result = runDelivery({
      root: args.root ?? undefined,
      world: args.world ?? undefined,
      targetPath: args.targetPath,
      runtimeDir: args.runtimeDir ?? undefined,
      apply: args.apply,
    });
    if (args.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            mode: result.mode,
            world: result.world,
            runtimeDir: result.runtimeDir,
            manifest: result.manifest,
            skipped: result.skipped,
            written: result.written,
          },
          null,
          2,
        )}\n`,
      );
    } else {
      process.stdout.write(`${formatReport(result)}\n`);
    }
    return EXIT_OK;
  } catch (error) {
    if (error instanceof DeliveryBoundaryError) {
      process.stderr.write(`deliver: ${ERROR_CODE_BOUNDARY}: ${error.message}\n`);
      return EXIT_BOUNDARY;
    }
    process.stderr.write(`deliver: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT_ERROR;
  }
}

const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
