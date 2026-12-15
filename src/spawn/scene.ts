/**
 * Spawn adapter `ScenePort` implementation: forward a `CueModel` to the engine
 * scene handle, logging and skipping when the handle is missing, stale or
 * throws.
 *
 * The port resolves its handle per call so a scene rebuild that replaces the
 * handle is observed immediately; a generation mismatch marks the handle stale.
 * The port never mutates a `CueModel` or a `WorldState` and imports no engine
 * type: `SceneHandle` is a plain structural interface the entry module supplies.
 */

import type { Logger } from '../core/index.js';
import type { CueModel } from '../presentation/cues.js';
import type { ScenePort } from '../presentation/scene-port.js';

/** Structural handle to the engine scene for one device. */
export interface SceneHandle {
  /** Generation of the scene this handle belongs to; a mismatch means stale. */
  generation: number;

  /**
   * Apply one cue to the engine scene.
   *
   * @param cue The cue to present.
   */
  apply(cue: CueModel): void;
}

/** Counters describing what the port did with the cues it received. */
export interface ScenePortStats {
  /** Cues handed to a valid handle without throwing. */
  presented: number;

  /** Cues skipped because the handle was missing, stale or threw. */
  skipped: number;
}

/**
 * Build the `ScenePort` implementation.
 *
 * @param getHandle Resolves the current scene handle, or `null` when absent.
 * @param log Logger used for skip warnings.
 * @param currentGeneration Generation of the current scene; a handle with a
 *   different generation is stale.
 * @returns The port and its live stats object.
 */
export function createScenePort(
  getHandle: () => SceneHandle | null,
  log: Logger,
  currentGeneration: number,
): { port: ScenePort; stats: ScenePortStats } {
  const stats: ScenePortStats = { presented: 0, skipped: 0 };

  const present = (cue: CueModel): void => {
    // Read as `unknown` so an absent handle (`null` or `undefined`) is handled
    // defensively at runtime even though the callback type says `SceneHandle | null`.
    const rawHandle: unknown = getHandle();
    if (rawHandle === null || rawHandle === undefined) {
      log.warn('scene handle missing; cue skipped', { kind: cue.kind, subject: cue.subject });
      stats.skipped += 1;
      return;
    }
    const handle = rawHandle as SceneHandle;
    if (handle.generation !== currentGeneration) {
      log.warn('scene handle stale; cue skipped', {
        kind: cue.kind,
        subject: cue.subject,
        generation: handle.generation,
        expected: currentGeneration,
      });
      stats.skipped += 1;
      return;
    }
    try {
      handle.apply(cue);
      stats.presented += 1;
    } catch (error: unknown) {
      log.warn('scene handle threw; cue skipped', { kind: cue.kind, error: String(error) });
      stats.skipped += 1;
    }
  };

  return { port: { present }, stats };
}
