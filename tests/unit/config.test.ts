import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SEED,
  LOG_LEVEL,
  MAX_INPUTS_PER_TICK,
  REPLAY_SCHEMA_VERSION,
  STATE_SCHEMA_VERSION,
  TICK_RATE_HZ,
} from '../../src/core/index.js';

describe('config constants', () => {
  it('config constants have the documented values', () => {
    // Arrange: nothing to set up; the constants are module-level values.

    // Act: read each rule-facing constant through the public barrel.

    // Assert: the documented values from the architecture Configuration table.
    expect(STATE_SCHEMA_VERSION).toBe(1);
    expect(REPLAY_SCHEMA_VERSION).toBe(1);
    expect(DEFAULT_SEED).toBe(1);
    expect(MAX_INPUTS_PER_TICK).toBe(1);
    expect(TICK_RATE_HZ).toBeNull();
    expect(LOG_LEVEL).toBe('warn');
  });
});
