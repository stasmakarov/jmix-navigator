import {
  computeModelRevision,
  scanProject,
  type ProjectScanResult,
} from '@jmix-navigator/core';

import { SNAPSHOT_DEBOUNCE_MS } from './constants.js';

export interface SnapshotView {
  scan: ProjectScanResult;
  modelRevision: string;
  /** True when the scan was served from cache without a fresh disk read. */
  stale: boolean;
}

/**
 * Lazily scans the workspace on first use and refreshes after a debounce window
 * elapses between tool calls. Within the window, returns the cached scan with
 * `stale: true` so clients know answers may not reflect edits made milliseconds ago.
 */
export class WorkspaceSnapshotCache {
  private scan: ProjectScanResult | null = null;
  private modelRevision: string | null = null;
  private lastScanFinishedAt = 0;

  constructor(
    private readonly workspaceRoot: string,
    private readonly debounceMs = SNAPSHOT_DEBOUNCE_MS,
  ) {}

  async getSnapshot(): Promise<SnapshotView> {
    const now = Date.now();
    const shouldRescan =
      this.scan === null || now - this.lastScanFinishedAt >= this.debounceMs;

    if (shouldRescan) {
      const fresh = await scanProject(this.workspaceRoot);
      this.scan = fresh;
      this.modelRevision = computeModelRevision(fresh);
      this.lastScanFinishedAt = Date.now();
      return {
        scan: fresh,
        modelRevision: this.modelRevision,
        stale: false,
      };
    }

    return {
      scan: this.scan!,
      modelRevision: this.modelRevision!,
      stale: true,
    };
  }
}