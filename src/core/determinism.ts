/**
 * Determinism services: the seeded PRNG, the logical clock context and the
 * shared 32-bit hash used for fork derivation and the entity digest.
 *
 * Randomness is a seeded mulberry32 generator owned per `Rng` instance; logical
 * time is the `tick` number. No module-level generator and no ambient entropy
 * exist here. `fnv1a32` is exported for `rules.ts` but is not part of the
 * public barrel.
 */

import { createLogger } from './log.js';
import type { Logger } from './log.js';
import { CoreInvariantError } from './state.js';

/** Logical time: ticks elapsed since the starting condition. */
export type Tick = number;

/** Seeded generator; `next()` returns a value in [0, 1). */
export interface Rng {
  next(): number;
  fork(label: string): Rng;
}

/** Everything a rule needs from the outside: randomness, time and logging. */
export interface DeterministicContext {
  rng: Rng;
  tick: Tick;
  log: Logger;
}

/** FNV-1a 32-bit offset basis. */
const FNV_OFFSET_BASIS = 2166136261;

/** FNV-1a 32-bit prime. */
const FNV_PRIME = 16777619;

/** 2^32, the modulus used to reduce a seed into the unsigned 32-bit range. */
const UINT32_MODULUS = 4294967296;

/** Narrow an unknown value to a non-null, non-array object record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reduce a finite seed to an unsigned 32-bit integer.
 *
 * Truncates toward zero, then reduces modulo 2^32 into [0, 4294967295], so
 * `0`, negative seeds and seeds above 2^32 are all valid and deterministic.
 *
 * @throws CoreInvariantError If `seed` is not a finite number.
 */
function normalizeSeed(seed: number): number {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    throw new CoreInvariantError('seed: must be a finite number');
  }
  const truncated = Math.trunc(seed);
  return ((truncated % UINT32_MODULUS) + UINT32_MODULUS) % UINT32_MODULUS;
}

/**
 * FNV-1a 32-bit hash of a string.
 *
 * Shared by fork derivation and the entity digest; exported for `rules.ts` and
 * deliberately not re-exported from the public barrel.
 *
 * @param text Input string.
 * @returns Unsigned 32-bit hash in [0, 4294967295].
 */
export function fnv1a32(text: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

/**
 * Create a seeded mulberry32 generator.
 *
 * Each call owns its own state cell; there is no shared generator. `fork(label)`
 * derives a child seed from `fnv1a32(label) XOR normalizedSeed`, where
 * `normalizedSeed` is the seed this generator was constructed with (not its
 * current draw state), so a fork is stable regardless of how many draws the
 * parent has taken.
 *
 * @param seed Finite seed; normalized to an unsigned 32-bit integer.
 * @returns A generator whose `next()` is in [0, 1).
 * @throws CoreInvariantError If `seed` is not a finite number.
 */
export function createRng(seed: number): Rng {
  const normalized = normalizeSeed(seed);
  let state = normalized;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_MODULUS;
  };

  const fork = (label: string): Rng => createRng(fnv1a32(label) ^ normalized);

  return { next, fork };
}

/**
 * Validate an untrusted value as a `DeterministicContext`.
 *
 * Exported for `rules.ts` so `step` can reject a malformed context with a
 * `CoreInvariantError`; not re-exported from the public barrel.
 *
 * @throws CoreInvariantError If the context is not an object or its tick is invalid.
 */
export function validateContext(ctx: unknown): DeterministicContext {
  if (!isRecord(ctx)) {
    throw new CoreInvariantError('ctx: must be a non-null object');
  }
  const tick = ctx['tick'];
  if (typeof tick !== 'number' || !Number.isSafeInteger(tick) || tick < 0) {
    throw new CoreInvariantError('tick: must be a non-negative safe integer');
  }
  return ctx as unknown as DeterministicContext;
}

/**
 * Create the deterministic context for an attempt.
 *
 * @param seed Finite attempt seed.
 * @returns A context with a fresh seeded generator, tick 0 and a `core` logger.
 * @throws CoreInvariantError If `seed` is not a finite number.
 */
export function createContext(seed: number): DeterministicContext {
  const rng = createRng(seed);
  return { rng, tick: 0, log: createLogger('core') };
}

/**
 * Return a new context with the logical clock advanced by one tick.
 *
 * The argument is never mutated; `rng` and `log` references are preserved.
 *
 * @throws CoreInvariantError If `ctx` is not an object or its tick is invalid.
 */
export function advance(ctx: DeterministicContext): DeterministicContext {
  const valid = validateContext(ctx);
  return { rng: valid.rng, tick: valid.tick + 1, log: valid.log };
}
