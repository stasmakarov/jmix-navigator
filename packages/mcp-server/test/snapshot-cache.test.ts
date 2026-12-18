import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

import { scanProject } from '@jmix-navigator/core';

import { WorkspaceSnapshotCache } from '../src/snapshot-cache.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const E2E_ROOT = path.join(PKG_ROOT, '../core/test/fixtures/jmix-composite-e2e');

describe('WorkspaceSnapshotCache', () => {
  it('returns stale false when serving cache within the debounce window', async () => {
    const cache = new WorkspaceSnapshotCache(E2E_ROOT);
    const first = await cache.getSnapshot();
    expect(first.stale).toBe(false);

    const second = await cache.getSnapshot();
    expect(second.stale).toBe(false);
    expect(second.modelRevision).toBe(first.modelRevision);
  });

  it('sets stale true when rescan fails but a previous snapshot exists', async () => {
    let calls = 0;
    const cache = new WorkspaceSnapshotCache(E2E_ROOT, {
      debounceMs: 0,
      logError: () => {},
      scan: async (root) => {
        calls += 1;
        if (calls === 1) {
          return scanProject(root);
        }
        throw new Error('simulated disk error');
      },
    });

    const first = await cache.getSnapshot();
    expect(first.stale).toBe(false);

    const second = await cache.getSnapshot();
    expect(second.stale).toBe(true);
    expect(second.modelRevision).toBe(first.modelRevision);
    expect(calls).toBe(2);
  });

  it('rejects when the first scan fails', async () => {
    const cache = new WorkspaceSnapshotCache(E2E_ROOT, {
      scan: async () => {
        throw new Error('first scan failed');
      },
    });

    await expect(cache.getSnapshot()).rejects.toThrow('first scan failed');
  });

  it('runs only one scanProject for concurrent getSnapshot calls', async () => {
    let scanCount = 0;
    const cache = new WorkspaceSnapshotCache(E2E_ROOT, {
      debounceMs: 0,
      scan: async (root) => {
        scanCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 40));
        return scanProject(root);
      },
    });

    const [a, b] = await Promise.all([cache.getSnapshot(), cache.getSnapshot()]);
    expect(scanCount).toBe(1);
    expect(a.modelRevision).toBe(b.modelRevision);
    expect(a.stale).toBe(false);
    expect(b.stale).toBe(false);
  });

  it('logs rescan failures to stderr when configured', async () => {
    let calls = 0;
    const logError = vi.fn();
    const cache = new WorkspaceSnapshotCache(E2E_ROOT, {
      debounceMs: 0,
      logError,
      scan: async (root) => {
        calls += 1;
        if (calls === 1) {
          return scanProject(root);
        }
        throw new Error('simulated disk error');
      },
    });

    await cache.getSnapshot();
    await cache.getSnapshot();
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining('simulated disk error'),
    );
  });
});