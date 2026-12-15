/**
 * Candidate B's pipeline factory: builds a pipeline containing exactly
 * Candidate B's lifecycle module using the shared `createPipeline` factory.
 */

import { createPipeline } from '../index.js';
import type { Pipeline } from '../index.js';
import { CANDIDATE_B_MODULE } from './module.js';

/**
 * Build Candidate B's pipeline.
 *
 * `createPipeline` validates the unique order and returns an ascending-order
 * copy; the candidate does not re-implement ordering.
 *
 * @returns A pipeline containing only Candidate B's lifecycle module.
 */
export function createCandidateBPipeline(): Pipeline {
  return createPipeline([CANDIDATE_B_MODULE]);
}
