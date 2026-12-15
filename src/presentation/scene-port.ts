/**
 * The smallest interface the adapter implements to receive presentation cues.
 *
 * Presentation never knows the engine: it hands a `CueModel` to a `ScenePort`
 * the adapter provides. This module imports only the `CueModel` type; it has
 * no engine, core or Node API dependency.
 */

import type { CueModel } from './cues.js';

/** Sink for presentation cues; implemented by the engine adapter. */
export interface ScenePort {
  /**
   * Present one cue on the engine scene.
   *
   * @param cue The cue to present.
   */
  present(cue: CueModel): void;
}
