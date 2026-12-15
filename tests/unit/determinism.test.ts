import { describe, expect, it } from 'vitest';

import {
  CoreInvariantError,
  advance,
  createContext,
  createRng,
} from '../../src/core/index.js';

/**
 * Run `run` and return the thrown value, failing the test when nothing is thrown.
 */
function captureError(run: () => void): unknown {
  try {
    run();
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the call to throw, but it returned normally');
}

/**
 * Assert that `run` throws a CoreInvariantError and return the narrowed error.
 */
function expectCoreInvariantError(run: () => void): CoreInvariantError {
  const error = captureError(run);
  expect(error).toBeInstanceOf(CoreInvariantError);
  if (!(error instanceof CoreInvariantError)) {
    throw new Error('Expected a CoreInvariantError instance');
  }
  return error;
}

describe('determinism: seeded Rng', () => {
  it('createRng with the same seed produces the same sequence on repeated construction', () => {
    // Arrange
    const seed = 42;
    const rngA = createRng(seed);
    const rngB = createRng(seed);

    // Act
    const valuesA = [rngA.next(), rngA.next(), rngA.next(), rngA.next(), rngA.next()];
    const valuesB = [rngB.next(), rngB.next(), rngB.next(), rngB.next(), rngB.next()];

    // Assert
    expect(valuesA).toEqual(valuesB);
    for (const value of valuesA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('createRng with different seeds produces different sequences', () => {
    // Arrange
    const rngA = createRng(1);
    const rngB = createRng(2);

    // Act
    const firstA = rngA.next();
    const firstB = rngB.next();

    // Assert
    expect(firstA).not.toBe(firstB);
  });

  it('createRng normalizes negative and large seeds deterministically', () => {
    // Arrange
    const seeds = [0, -1, 4294967296, 9007199254740991];

    // Act
    const firstValues = seeds.map((seed) => createRng(seed).next());
    const negativeOne = createRng(-1).next();
    const maxUint32 = createRng(4294967295).next();

    // Assert
    for (const value of firstValues) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    // -1 and 4294967295 normalize to the same unsigned 32-bit seed.
    expect(negativeOne).toBe(maxUint32);
  });

  it('createRng throws CoreInvariantError for a non-finite seed', () => {
    // Arrange
    const badSeeds = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

    // Act + Assert
    for (const badSeed of badSeeds) {
      const error = expectCoreInvariantError(() => createRng(badSeed));
      expect(error.name).toBe('CoreInvariantError');
      expect(error.code).toBe('E-CORE-INVARIANT');
    }
  });

  it('fork(label) is stable regardless of parent draw count', () => {
    // Arrange
    const parentA = createRng(7);
    const parentB = createRng(7);
    parentA.next();
    parentA.next();
    parentA.next();

    // Act
    const childA = parentA.fork('combat');
    const childB = parentB.fork('combat');

    // Assert
    expect(childA.next()).toBe(childB.next());
  });

  it('fork(label) differs across labels and across parent seeds', () => {
    // Arrange
    const parent = createRng(7);

    // Act
    const childA = parent.fork('a');
    const childB = parent.fork('b');
    const childC = createRng(8).fork('a');

    // Assert
    expect(childA.next()).not.toBe(childB.next());
    expect(parent.fork('a').next()).not.toBe(childC.next());
  });
});

describe('determinism: DeterministicContext', () => {
  it('createContext starts with tick 0 and a logger', () => {
    // Arrange
    const seed = 5;

    // Act
    const ctx = createContext(seed);

    // Assert
    expect(ctx.tick).toBe(0);
    expect(typeof ctx.rng.next).toBe('function');
    expect(typeof ctx.rng.fork).toBe('function');
    expect(typeof ctx.log.debug).toBe('function');
    expect(typeof ctx.log.info).toBe('function');
    expect(typeof ctx.log.warn).toBe('function');
    expect(typeof ctx.log.error).toBe('function');
  });

  it('advance returns a new context with tick incremented and does not mutate the input', () => {
    // Arrange
    const ctx = createContext(5);

    // Act
    const next = advance(ctx);

    // Assert
    expect(next.tick).toBe(1);
    expect(ctx.tick).toBe(0);
    expect(next).not.toBe(ctx);
    expect(next.rng).toBe(ctx.rng);
    expect(next.log).toBe(ctx.log);
  });
});
