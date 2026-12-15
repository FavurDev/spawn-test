import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../../src/core/index.js';
import type { LogSink } from '../../src/core/index.js';

describe('log: createLogger', () => {
  it('createLogger emits to a custom sink at or above the configured level', () => {
    // Arrange
    const sink = vi.fn<LogSink>();
    const logger = createLogger('core', { level: 'info', sink });

    // Act
    logger.debug('d');
    logger.info('i', { a: 1 });
    logger.warn('w');
    logger.error('e');

    // Assert
    expect(sink).toHaveBeenCalledTimes(3);
    expect(sink).toHaveBeenNthCalledWith(1, 'info', 'i', { a: 1 });
    expect(sink).toHaveBeenNthCalledWith(2, 'warn', 'w', {});
    expect(sink).toHaveBeenNthCalledWith(3, 'error', 'e', {});
  });

  it('createLogger redacts credential-named fields before the sink', () => {
    // Arrange
    const sink = vi.fn<LogSink>();
    const logger = createLogger('core', { level: 'debug', sink });
    const fields = { password: 'hunter2', token: 'abc', user: 'u1' };

    // Act
    logger.info('login', fields);

    // Assert
    expect(sink).toHaveBeenCalledTimes(1);
    const call = sink.mock.calls[0];
    expect(call).toBeDefined();
    const emittedFields = call?.[2];
    expect(emittedFields).toEqual({
      password: '[redacted]',
      token: '[redacted]',
      user: 'u1',
    });
    // The caller's object is never mutated.
    expect(fields).toEqual({ password: 'hunter2', token: 'abc', user: 'u1' });
  });

  it('createLogger never throws when the sink throws, and stops calling the sink afterwards', () => {
    // Arrange
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sink = vi.fn<LogSink>(() => {
      throw new Error('sink failure');
    });
    const logger = createLogger('core', { level: 'debug', sink });

    // Act + Assert: neither call throws.
    expect(() => {
      logger.info('first');
    }).not.toThrow();
    expect(() => {
      logger.info('second');
    }).not.toThrow();

    // Assert: the sink is called once, then disabled; one guarded fallback warn is attempted.
    expect(sink).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("createLogger defaults to the config LOG_LEVEL ('warn')", () => {
    // Arrange
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const logger = createLogger('core');

    // Act
    logger.info('hidden');
    logger.warn('shown');

    // Assert
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('shown');
  });
});
