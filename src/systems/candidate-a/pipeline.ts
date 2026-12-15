/**
 * Candidate A's pipeline factory: a fixed one-module pipeline built with the
 * shared `createPipeline`.
 */

import { createPipeline } from '../index.js';
import type { Pipeline } from '../index.js';
import { candidateASystem } from './system.js';

/**
 * Build candidate A's pipeline.
 *
 * The pipeline holds only candidate A's module; a caller that wants to test
 * module removal passes `createPipeline([])` to `runCandidateAReplay` or
 * `stepCandidateA`.
 *
 * @returns A pipeline containing candidate A's single module.
 */
export function createCandidateAPipeline(): Pipeline {
  return createPipeline([candidateASystem]);
}
