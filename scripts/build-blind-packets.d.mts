/**
 * Type declarations for scripts/build-blind-packets.mjs.
 *
 * scripts/ is not part of the tsconfig.json include list, so this sibling
 * declaration file gives the TypeScript unit test
 * (tests/unit/build-blind-packets.test.ts) typed access to the exported API
 * without changing the typecheck project.
 */

export const MODULE_SOURCE_DIR: string;
export const REPLAY_DIR: string;
export const LABELS: readonly string[];
export const FORBIDDEN_FIELDS: readonly string[];
export const EXIT_OK: number;
export const EXIT_ERROR: number;

export class PacketHygieneError extends Error {
  readonly code: string;
  constructor(message: string);
}

export interface BuildPacketOptions {
  root: string;
  label: string;
  candidateId: string;
}

export interface BuildPacketResult {
  label: string;
  packetDir: string;
  moduleFiles: number;
  files: string[];
}

export interface ParsedPacketArgs {
  root: string | null;
  help: boolean;
}

export function resolveRepoRoot(): string;
export function stripComments(source: string): string;
export function rewriteReferences(source: string): string;
export function neutralize(source: string, label: string): string;
export function tidy(source: string): string;
export function extractCueKinds(constantsSource: string, candidateId: string): string[];
export function scanPacket(packetDir: string, label: string): string[];
export function buildPacket(options: BuildPacketOptions): BuildPacketResult;
export function parseArgs(argv: string[]): ParsedPacketArgs;
export function main(argv: string[]): number;
