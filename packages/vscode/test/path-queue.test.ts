import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DebouncedPathQueue } from '../src/scan/path-queue.js';

describe('DebouncedPathQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid events for the same path', async () => {
    const flushed: string[] = [];
    const queue = new DebouncedPathQueue(200, async (ops) => {
      for (const op of ops) {
        flushed.push(`${op.type}:${op.path}`);
      }
    });

    queue.schedule({ type: 'update', path: '/tmp/A.java' });
    queue.schedule({ type: 'update', path: '/tmp/A.java' });
    queue.schedule({ type: 'remove', path: '/tmp/A.java' });

    await vi.advanceTimersByTimeAsync(199);
    expect(flushed).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(flushed).toEqual(['remove:/tmp/A.java']);

    queue.dispose();
  });

  it('flushes distinct paths in one batch', async () => {
    const count = { n: 0 };
    const queue = new DebouncedPathQueue(100, async (ops) => {
      count.n = ops.length;
    });

    queue.schedule({ type: 'update', path: '/a.java' });
    queue.schedule({ type: 'update', path: '/b.java' });
    await vi.advanceTimersByTimeAsync(100);
    expect(count.n).toBe(2);
    queue.dispose();
  });
});