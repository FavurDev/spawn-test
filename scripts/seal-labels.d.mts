/**
 * Type declarations for scripts/seal-labels.mjs.
 *
 * scripts/ is not part of the tsconfig.json include list, so this sibling
 * declaration file gives the TypeScript unit test (tests/unit/seal-labels.test.ts)
 * typed access to the exported API without changing the typecheck project.
 */

export const CANDIDATE_IDS: readonly string[];
export const LABELS: readonly string[];
export const REVIEWS_DIR: string;
export const KEY_FILE_NAME: string;
export const DIGEST_FILE_NAME: string;
export const SEALED_KEY_FORMAT: string;
export const NONCE_BYTES: number;
export const NONCE_PATTERN: RegExp;
export const EXIT_OK: number;
export const EXIT_ERROR: number;

export class SealExistsError extends Error {
  readonly code: string;
  constructor(message: string);
}

export interface SealedKey {
  labelA: string;
  labelB: string;
  sealedAtUtc: string;
  nonce: string;
}

export interface SealedKeyEnvelope {
  format: string;
  sealed: string;
}

export interface LabelAssignment {
  labelA: string;
  labelB: string;
}

export interface SealOptions {
  root?: string;
  draw?: number;
  now?: string;
  nonceHex?: string;
}

export interface SealResult {
  digest: string;
  keyPath: string;
  digestPath: string;
}

export interface ParsedSealArgs {
  root: string | null;
  help: boolean;
}

export function resolveRepoRoot(): string;
export function computeSha256(data: string | Uint8Array): string;
export function drawLabelAssignment(draw: number): LabelAssignment;
export function buildKey(options?: SealOptions): SealedKey;
export function validateKey(value: unknown): boolean;
export function encodeSealedKey(key: SealedKey): SealedKeyEnvelope;
export function decodeSealedKey(value: unknown): SealedKey;
export function sealLabels(options?: SealOptions): SealResult;
export function parseArgs(argv: string[]): ParsedSealArgs;
export function main(argv: string[]): number;
