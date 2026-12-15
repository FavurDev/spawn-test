/**
 * Spawn adapter scene port suite (Sprint 1, Task 7): the `ScenePort`
 * implementation forwards a `CueModel` to the engine scene handle and logs and
 * skips the cue when the handle is missing, stale or throws.
 *
 * All tests are pure and synchronous: no timers, randomness, I/O, network or
 * engine globals. The handle is a plain structural test double and the logger
 * is a `createLogger` with a recording sink.
 */

import { describe, expect, it } from 'vitest';

import { createLogger } from '../../src/core/index.js';
import type { LogLevelName, LogSink } from '../../src/core/index.js';
import type { CueModel } from '../../src/presentation/cues.js';
import { createScenePort } from '../../src/spawn/scene.js';
import type { SceneHandle } from '../../src/spawn/scene.js';

/** One recorded log emission captured by the recording sink. */
interface LogRecord {
  level: LogLevelName;
  message: string;
  fields: Record<string, unknown>;
}

/** Build a recording logger sink that appends every emission to `records`. */
function recordingSink(records: LogRecord[]): LogSink {
  return (level, message, fields) => {
    records.push({ level, message, fields });
  };
}

/** Build a logger that records every emission into `records`. */
function recordingLogger(records: LogRecord[]): ReturnType<typeof createLogger> {
  return createLogger('spawn-scene-test', { level: 'debug', sink: recordingSink(records) });
}

/** Build a representative CueModel. */
function makeCue(): CueModel {
  return { kind: 'counter-changed', subject: null, intensity: 1, label: null };
}

/** Build a handle that records every applied cue and reports the given generation. */
function recordingHandle(generation: number, applied: CueModel[]): SceneHandle {
  return {
    generation,
    apply: (cue: CueModel) => {
      applied.push(cue);
    },
  };
}

describe('spawn scene: valid handle', () => {
  it('a valid handle receives the cue once and the stats count one presentation', () => {
    // Arrange
    const records: LogRecord[] = [];
    const applied: CueModel[] = [];
    const handle = recordingHandle(1, applied);
    const { port, stats } = createScenePort(() => handle, recordingLogger(records), 1);
    const cue = makeCue();

    // Act
    port.present(cue);

    // Assert
    expect(applied).toEqual([cue]);
    expect(stats.presented).toBe(1);
    expect(stats.skipped).toBe(0);
    expect(records).toHaveLength(0);
  });
});

describe('spawn scene: missing, stale and throwing handles are skipped', () => {
  it('a missing handle skips the cue, logs one warn and does not throw', () => {
    // Arrange
    const records: LogRecord[] = [];
    const { port, stats } = createScenePort(() => null, recordingLogger(records), 1);

    // Act
    port.present(makeCue());

    // Assert
    expect(stats.presented).toBe(0);
    expect(stats.skipped).toBe(1);
    expect(records.filter((record) => record.level === 'warn')).toHaveLength(1);
  });

  it('a stale handle is not applied, logs one warn and counts the cue as skipped', () => {
    // Arrange
    const records: LogRecord[] = [];
    const applied: CueModel[] = [];
    const staleHandle = recordingHandle(1, applied);
    const { port, stats } = createScenePort(() => staleHandle, recordingLogger(records), 2);

    // Act
    port.present(makeCue());

    // Assert
    expect(applied).toHaveLength(0);
    expect(stats.presented).toBe(0);
    expect(stats.skipped).toBe(1);
    expect(records.filter((record) => record.level === 'warn')).toHaveLength(1);
  });

  it('a throwing handle is contained, logs one warn and counts the cue as skipped', () => {
    // Arrange
    const records: LogRecord[] = [];
    const throwingHandle: SceneHandle = {
      generation: 1,
      apply: () => {
        throw new Error('scene exploded');
      },
    };
    const { port, stats } = createScenePort(() => throwingHandle, recordingLogger(records), 1);

    // Act + Assert
    expect(() => {
      port.present(makeCue());
    }).not.toThrow();
    expect(stats.presented).toBe(0);
    expect(stats.skipped).toBe(1);
    expect(records.filter((record) => record.level === 'warn')).toHaveLength(1);
  });
});

describe('spawn scene: the port never mutates the cue', () => {
  it('present leaves the cue unchanged', () => {
    // Arrange
    const records: LogRecord[] = [];
    const applied: CueModel[] = [];
    const handle = recordingHandle(1, applied);
    const { port } = createScenePort(() => handle, recordingLogger(records), 1);
    const cue = makeCue();
    const cueBefore = structuredClone(cue);

    // Act
    port.present(cue);

    // Assert
    expect(cue).toEqual(cueBefore);
  });
});
