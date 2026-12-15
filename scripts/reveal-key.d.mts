/**
 * Type declarations for scripts/reveal-key.mjs.
 *
 * scripts/ is not part of the tsconfig.json include list, so this sibling
 * declaration file gives the TypeScript unit test (tests/unit/reveal-key.test.ts)
 * typed access to the exported API without changing the typecheck project.
 */

export const RULING_FILE_NAME: string;
export const LOCK_FILE_NAME: string;
export const REVEALED_FILE_NAME: string;
export const REVEALED_HEADING: string;
export const DEFAULT_REVIEWER: string;
export const EXIT_OK: number;
export const EXIT_ERROR: number;

export interface VerifiedLock {
  rulingPath: string;
  lockPath: string;
  rulingText: string;
  prefix: string;
  digest: string;
  lockCommit: string;
  keyPath: string;
  keyDigest: string;
}

export interface RevealOptions {
  root?: string;
  reviewer?: string;
  now?: string;
}

export interface RevealedKey {
  labelA: string;
  labelB: string;
  lockedRulingSha256: string;
  lockCommit: string;
  revealedAtUtc: string;
  reviewer: string;
}

export interface RevealResult extends RevealedKey {
  revealedPath: string;
  rulingPath: string;
}

export interface ParsedRevealArgs {
  root: string | null;
  reviewer: string | null;
  help: boolean;
}

export function resolveRepoRoot(): string;
export function readLockedPrefix(rulingText: string): string;
export function findLockCommit(root: string, digest: string): string | null;
export function verifyLock(root: string): VerifiedLock;
export function revealKey(options?: RevealOptions): RevealResult;
export function parseArgs(argv: string[]): ParsedRevealArgs;
export function main(argv: string[]): number;
