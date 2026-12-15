/**
 * Candidate A's replay route: replay a fixture through candidate A's pipeline
 * and report the normalized outcome, the divergence tick and the per-tick cue
 * sequence.
 */

import {
  advance,
  createContext,
  createInitialState,
  divergedAtTick,
  normalize,
  runReplay,
} from '../../core/index.js';
import type {
  Action,
  InputEvent,
  InputTrace,
  LogicalOutcome,
  ReplayFixture,
  ReplayResult,
} from '../../core/index.js';
import type { Pipeline } from '../index.js';
import { deriveCandidateACue } from './cues.js';
import type { CandidateACue } from './cues.js';
import { createCandidateAPipeline } from './pipeline.js';
import { stepCandidateA } from './step.js';

/** Result of replaying a candidate A fixture: the core result plus per-tick cues. */
export interface CandidateAReplayResult extends ReplayResult {
  /** Per-tick cue sequence, one cue per stepped tick. */
  readonly cues: readonly CandidateACue[];
}

/** Produce a defensive copy of the trace so the result cannot alias the fixture. */
function copyTrace(trace: InputTrace): InputTrace {
  const copied: InputEvent[] = [];
  for (const event of trace) {
    copied.push({
      tick: event.tick,
      action: { kind: event.action.kind, target: event.action.target, value: event.action.value },
    });
  }
  return copied;
}

/**
 * Replay a candidate A fixture through candidate A's pipeline.
 *
 * Core `runReplay` runs first as the format gate (its result is discarded), so
 * a malformed fixture throws `ReplayFormatError` before any state is created.
 * The step count mirrors core `runReplay`: `max(expected.tick, lastEventTick + 1)`.
 *
 * @param fixture Fixture to replay; never mutated.
 * @param pipeline Pipeline to step through; defaults to `createCandidateAPipeline()`.
 * @returns The final outcome, trace copy, divergence tick and per-tick cues.
 * @throws ReplayFormatError If the fixture fails the core format gate.
 */
export function runCandidateAReplay(
  fixture: ReplayFixture,
  pipeline?: Pipeline,
): CandidateAReplayResult {
  const activePipeline = pipeline ?? createCandidateAPipeline();
  runReplay(fixture);

  let state = createInitialState(fixture.seed);
  let ctx = createContext(fixture.seed);

  const lastEvent = fixture.trace[fixture.trace.length - 1];
  const lastEventTick = lastEvent === undefined ? -1 : lastEvent.tick;
  const stepCount = Math.max(fixture.expected.tick, lastEventTick + 1);

  const outcomes: LogicalOutcome[] = [normalize(state)];
  const cues: CandidateACue[] = [];
  let cursor = 0;

  for (let t = 0; t < stepCount; t += 1) {
    let action: Action | null = null;
    const event = fixture.trace[cursor];
    if (event !== undefined && event.tick === t) {
      action = event.action;
      cursor += 1;
    }
    const prev = state;
    const result = stepCandidateA(state, action, ctx, activePipeline);
    state = result.state;
    ctx = advance(ctx);
    outcomes.push(normalize(state));
    cues.push(deriveCandidateACue(prev, state));
  }

  const finalOutcome = outcomes[outcomes.length - 1];
  if (finalOutcome === undefined) {
    // Unreachable: outcomes is seeded with the starting outcome.
    throw new Error('candidate-a replay: no outcome produced');
  }

  return {
    fixtureId: fixture.id,
    outcome: finalOutcome,
    trace: copyTrace(fixture.trace),
    divergedAtTick: divergedAtTick(outcomes, fixture.expected),
    cues,
  };
}
