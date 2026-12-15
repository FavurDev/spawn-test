import { describe, expect, it, vi } from 'vitest';

import {
  NEUTRAL_SYSTEM,
  PipelineOrderError,
  createPipeline,
} from '../../src/systems/index.js';
import type { SystemModule } from '../../src/systems/index.js';
import {
  createContext,
  createInitialState,
  createLogger,
  createRng,
} from '../../src/core/index.js';
import type {
  DeterministicContext,
  LogLevelName,
  LogSink,
  WorldState,
} from '../../src/core/index.js';

/** One recorded log emission captured by the recording sink. */
interface LogRecord {
  level: LogLevelName;
  message: string;
  fields: Record<string, unknown>;
}

/** Build a module from an explicit apply function. */
function makeModule(
  id: string,
  order: number,
  apply: (state: WorldState, ctx: DeterministicContext) => WorldState,
): SystemModule {
  return { id, order, apply };
}

/**
 * Build a module whose apply records its id and returns a fresh state object
 * (new top-level object and new counters map). When `outputs` is supplied, each
 * produced state is also pushed there so a test can assert reference identity.
 */
function recordingModule(
  id: string,
  order: number,
  log: string[],
  outputs?: WorldState[],
): SystemModule {
  return {
    id,
    order,
    apply: (state) => {
      log.push(id);
      const next: WorldState = { ...state, counters: { ...state.counters } };
      outputs?.push(next);
      return next;
    },
  };
}

/** Run `run` and return the thrown value, failing the test when nothing is thrown. */
function captureError(run: () => void): unknown {
  try {
    run();
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the call to throw, but it returned normally');
}

/** Assert that `run` throws a PipelineOrderError and return the narrowed error. */
function expectPipelineOrderError(run: () => void): PipelineOrderError {
  const error = captureError(run);
  expect(error).toBeInstanceOf(PipelineOrderError);
  if (!(error instanceof PipelineOrderError)) {
    throw new Error('Expected a PipelineOrderError instance');
  }
  return error;
}

/** Build a recording logger sink that appends every emission to `records`. */
function recordingSink(records: LogRecord[]): LogSink {
  return (level, message, fields) => {
    records.push({ level, message, fields });
  };
}

/**
 * Build the deterministic context used by every case. Without a sink the
 * context comes from `createContext(7)`; with a sink the logger is a
 * `createLogger('systems-test', { level: 'debug', sink })` double.
 */
function makeCtx(sink?: LogSink): DeterministicContext {
  if (sink === undefined) {
    return createContext(7);
  }
  return {
    rng: createRng(7),
    tick: 0,
    log: createLogger('systems-test', { level: 'debug', sink }),
  };
}

/** Build the shared pre-tick state: seed 1 with one counter and one flag. */
function baseState(): WorldState {
  const initial = createInitialState(1);
  return {
    ...initial,
    counters: { count: 0 },
    flags: { ready: false },
  };
}

describe('systems: createPipeline ordering validation', () => {
  it('createPipeline rejects duplicate order values with PipelineOrderError', () => {
    // Arrange
    const applyA = vi.fn((state: WorldState): WorldState => state);
    const applyB = vi.fn((state: WorldState): WorldState => state);
    const a = makeModule('a', 10, applyA);
    const b = makeModule('b', 10, applyB);

    // Act
    const error = expectPipelineOrderError(() => createPipeline([a, b]));

    // Assert
    expect(error.code).toBe('E-PIPELINE-ORDER');
    expect(error.name).toBe('PipelineOrderError');
    expect(error.detail).toContain('10');
    expect(applyA).not.toHaveBeenCalled();
    expect(applyB).not.toHaveBeenCalled();
  });

  it('createPipeline rejects a duplicate order that is not adjacent in the input', () => {
    // Arrange
    const first = makeModule('first', 30, (state) => state);
    const middle = makeModule('middle', 10, (state) => state);
    const last = makeModule('last', 30, (state) => state);

    // Act
    const error = expectPipelineOrderError(() => createPipeline([first, middle, last]));

    // Assert
    expect(error.code).toBe('E-PIPELINE-ORDER');
    expect(error.detail).toContain('30');
  });

  it('createPipeline accepts distinct orders and stores them ascending without mutating the input array', () => {
    // Arrange
    const input = [
      makeModule('twenty', 20, (state) => state),
      makeModule('ten', 10, (state) => state),
      makeModule('thirty', 30, (state) => state),
    ];
    const inputIds = input.map((module) => module.id);

    // Act
    const pipeline = createPipeline(input);

    // Assert
    expect(pipeline.modules.map((module) => module.order)).toEqual([10, 20, 30]);
    expect(input.map((module) => module.id)).toEqual(inputIds);
  });
});

describe('systems: applySystems ordering and chaining', () => {
  it('applySystems applies modules in ascending order', () => {
    // Arrange
    const calls: string[] = [];
    const outputs: WorldState[] = [];
    const pipeline = createPipeline([
      recordingModule('c', 30, calls, outputs),
      recordingModule('a', 10, calls, outputs),
      recordingModule('b', 20, calls, outputs),
    ]);
    const state = baseState();
    const ctx = makeCtx();

    // Act
    const result = pipeline.applySystems(state, ctx);

    // Assert
    expect(calls).toEqual(['a', 'b', 'c']);
    expect(result).not.toBe(state);
    expect(result).toBe(outputs.at(-1));
  });

  it("applySystems passes each module the previous module's output", () => {
    // Arrange
    let observed: number | undefined;
    const first: SystemModule = {
      id: 'a',
      order: 10,
      apply: (state) => ({ ...state, counters: { ...state.counters, count: 1 } }),
    };
    const second: SystemModule = {
      id: 'b',
      order: 20,
      apply: (state) => {
        observed = state.counters['count'];
        return { ...state, counters: { ...state.counters, count: 2 } };
      },
    };
    const pipeline = createPipeline([second, first]);

    // Act
    const result = pipeline.applySystems(baseState(), makeCtx());

    // Assert
    expect(observed).toBe(1);
    expect(result.counters['count']).toBe(2);
  });
});

describe('systems: applySystems purity', () => {
  it('applySystems does not mutate the input state', () => {
    // Arrange
    const state = baseState();
    const before = structuredClone(state);
    const bump: SystemModule = {
      id: 'bump',
      order: 10,
      apply: (current) => ({
        ...current,
        counters: { ...current.counters, count: (current.counters['count'] ?? 0) + 1 },
      }),
    };
    const pipeline = createPipeline([bump]);

    // Act
    const result = pipeline.applySystems(state, makeCtx());

    // Assert
    expect(state).toEqual(before);
    expect(state.counters).toEqual(before.counters);
    expect(result).not.toBe(state);
    expect(result.counters).not.toBe(state.counters);
  });

  it('applySystems with an empty module list returns the input state unchanged', () => {
    // Arrange
    const pipeline = createPipeline([]);
    const state = baseState();

    // Act
    const result = pipeline.applySystems(state, makeCtx());

    // Assert
    expect(pipeline.modules).toEqual([]);
    expect(result).toBe(state);
  });
});

describe('systems: applySystems failure containment', () => {
  it('a throwing system aborts the tick and the pre-tick state is returned', () => {
    // Arrange
    const calls: string[] = [];
    const records: LogRecord[] = [];
    const ctx = makeCtx(recordingSink(records));
    const state = baseState();
    const before = structuredClone(state);
    const pipeline = createPipeline([
      recordingModule('ok', 10, calls),
      makeModule('boom', 20, () => {
        calls.push('boom');
        throw new Error('boom');
      }),
      recordingModule('after', 30, calls),
    ]);

    // Act
    const result = pipeline.applySystems(state, ctx);

    // Assert
    expect(result).toBe(state);
    expect(calls).toEqual(['ok', 'boom']);
    const warns = records.filter((record) => record.level === 'warn');
    expect(warns.length).toBeGreaterThanOrEqual(1);
    expect(warns.some((record) => record.fields['moduleId'] === 'boom')).toBe(true);
    expect(state).toEqual(before);
  });

  it('a throwing first system returns the pre-tick state and logs its id', () => {
    // Arrange
    const records: LogRecord[] = [];
    const ctx = makeCtx(recordingSink(records));
    const state = baseState();
    const pipeline = createPipeline([
      makeModule('boom', 10, () => {
        throw new Error('boom');
      }),
    ]);

    // Act
    const result = pipeline.applySystems(state, ctx);

    // Assert
    expect(result).toBe(state);
    const warns = records.filter((record) => record.level === 'warn');
    expect(warns).toHaveLength(1);
    expect(warns[0]?.fields['moduleId']).toBe('boom');
  });
});

describe('systems: NEUTRAL_SYSTEM', () => {
  it('NEUTRAL_SYSTEM is a design-neutral pure module', () => {
    // Arrange
    const state = baseState();
    const before = structuredClone(state);
    const ctx = makeCtx();

    // Act
    const result = NEUTRAL_SYSTEM.apply(state, ctx);

    // Assert
    expect(NEUTRAL_SYSTEM.id.length).toBeGreaterThan(0);
    expect(typeof NEUTRAL_SYSTEM.order).toBe('number');
    expect(result).not.toBe(state);
    expect(result).toEqual(before);
    expect(state).toEqual(before);
    expect(result.entities).not.toBe(state.entities);
  });

  it('NEUTRAL_SYSTEM composes in a pipeline without changing the outcome', () => {
    // Arrange
    const pipeline = createPipeline([NEUTRAL_SYSTEM]);
    const state = baseState();

    // Act
    const result = pipeline.applySystems(state, makeCtx());

    // Assert
    expect(result).toEqual(state);
    expect(result).not.toBe(state);
  });
});
