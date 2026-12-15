/**
 * Candidate B's replay route: replays a `ReplayFixture` through
 * `stepCandidateB` and the given pipeline, mirroring the core `runReplay`
 * stepping so the candidate's recorded trace can be compared with its
 * predicted outcome.
 *
 * The fixture is never mutated: state, context and outcomes are fresh values
 * and the returned trace is a defensive copy. A divergence is returned in
 * `divergedAtTick`, never thrown.
 */

import {
  advance,
  createContext,
  createInitialState,
  divergedAtTick,
  normalize,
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
import { stepCandidateB } from './step.js';

/** Return a shallow copy of an action. */
function copyAction(action: Action): Action {
  return { kind: action.kind, target: action.target, value: action.value };
}

/**
 * Produce a defensive copy of the trace so `ReplayResult.trace` cannot alias
 * the fixture.
 *
 * @param trace Trace to copy.
 * @returns A fresh trace whose events and actions are new objects.
 */
function copyTrace(trace: InputTrace): InputTrace {
  const copied: InputEvent[] = [];
  for (const event of trace) {
    copied.push({ tick: event.tick, action: copyAction(event.action) });
  }
  return copied;
}

/**
 * Replay a fixture through Candidate B's step function and pipeline.
 *
 * @param fixture Fixture to replay; never mutated.
 * @param pipeline Pipeline to route transitions through.
 * @returns `{ fixtureId, outcome, trace, divergedAtTick }`.
 */
export function replayCandidateB(fixture: ReplayFixture, pipeline: Pipeline): ReplayResult {
  let state = createInitialState(fixture.seed);
  let ctx = createContext(fixture.seed);

  const lastEvent = fixture.trace[fixture.trace.length - 1];
  const lastEventTick = lastEvent === undefined ? -1 : lastEvent.tick;
  const stepCount = Math.max(fixture.expected.tick, lastEventTick + 1);

  const outcomes: LogicalOutcome[] = [normalize(state)];
  let cursor = 0;

  for (let t = 0; t < stepCount; t += 1) {
    let action: Action | null = null;
    const event = fixture.trace[cursor];
    if (event !== undefined && event.tick === t) {
      action = event.action;
      cursor += 1;
    }
    const result = stepCandidateB(state, action, ctx, pipeline);
    state = result.state;
    ctx = advance(ctx);
    outcomes.push(normalize(state));
  }

  const finalOutcome = outcomes[outcomes.length - 1];
  if (finalOutcome === undefined) {
    // Unreachable: outcomes is seeded with the starting outcome.
    throw new Error('candidate-b replay: outcomes: replay produced no outcome');
  }

  return {
    fixtureId: fixture.id,
    outcome: finalOutcome,
    trace: copyTrace(fixture.trace),
    divergedAtTick: divergedAtTick(outcomes, fixture.expected),
  };
}
