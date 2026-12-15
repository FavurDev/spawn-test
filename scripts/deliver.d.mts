/**
 * Type declarations for scripts/deliver.mjs.
 *
 * scripts/ is not part of the tsconfig.json include list, so this sibling declaration file
 * gives the TypeScript unit test (tests/unit/deliver.test.ts) typed access to the exported
 * API without changing the typecheck project.
 */

export const ALLOWLIST: readonly string[];
export const DEFAULT_RUNTIME_DIR: string;
export const ERROR_CODE_BOUNDARY: string;
export const EXIT_OK: number;
export const EXIT_ERROR: number;
export const EXIT_BOUNDARY: number;

export class DeliveryBoundaryError extends Error {
  readonly code: string;
  constructor(message: string);
}

export interface ManifestEntry {
  source: string;
  destination: string;
}

export interface DeliveryOptions {
  root?: string;
  world?: string;
  targetPath?: string | null;
  runtimeDir?: string;
  apply?: boolean;
}

export interface DeliveryResult {
  mode: 'dry-run' | 'apply';
  world: string;
  runtimeDir: string;
  manifest: ManifestEntry[];
  skipped: string[];
  written: ManifestEntry[];
}

export interface ParsedArgs {
  apply: boolean;
  json: boolean;
  help: boolean;
  root: string | null;
  world: string | null;
  targetPath: string | null;
  runtimeDir: string | null;
}

export interface ManifestContext {
  world: string;
  runtimeDir: string;
}

export interface ApplyContext {
  root: string;
  world: string;
  runtimeDir: string;
}

export interface BuiltManifest {
  world: string;
  runtimeDir: string;
  manifest: ManifestEntry[];
  skipped: string[];
}

export function resolveRepoRoot(): string;
export function isPathInside(parent: string, child: string): boolean;
export function validateRuntimeDir(runtimeDir: string): string;
export function assertAllowedDestination(entry: ManifestEntry, context: ManifestContext): void;
export function validateManifest(entries: ManifestEntry[], context: ManifestContext): void;
export function readWorldCheckout(options: { root: string; targetPath?: string | null }): string;
export function buildManifest(options: {
  root: string;
  world: string;
  runtimeDir: string;
}): BuiltManifest;
export function applyManifest(entries: ManifestEntry[], context: ApplyContext): ManifestEntry[];
export function runDelivery(options?: DeliveryOptions): DeliveryResult;
export function parseArgs(argv: string[]): ParsedArgs;
export function formatReport(result: DeliveryResult): string;
export function main(argv: string[]): number;
