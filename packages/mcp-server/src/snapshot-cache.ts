import path from 'node:path';

import {
  computeModelRevision,
  scanProject,
  type ProjectScanResult,
} from '@jmix-navigator/core';

import { SNAPSHOT_DEBOUNCE_MS } from './constants.js';

export type ScanProjectFn = (workspaceRoot: string) => Promise<ProjectScanResult>;

export interface SnapshotView {
  scan: ProjectScanResult;
  modelRevision: string;
  /**
   * True when the answer may be outdated because a fresh disk scan failed and an
   * older cached snapshot is being served instead.
   */
  stale: boolean;
}

export interface WorkspaceSnapshotCacheOptions {
  debounceMs?: number;
  scan?: ScanProjectFn;
  logError?: (message: string) => void;
}

/**
 * Lazily scans the workspace on first use. Within the debounce window after a
 * successful scan, returns the cached snapshot with `stale: false`. After the
 * window, attempts a rescan; if rescan fails but a prior snapshot exists, returns
 * that snapshot with `stale: true` (and logs to stderr). If there is no prior
 * snapshot, `getSnapshot()` rejects.
 */
export class WorkspaceSnapshotCache {
  private scan: ProjectScanResult | null = null;
  private modelRevision: string | null = null;
  private lastScanFinishedAt = 0;
  private scanInFlight: Promise<SnapshotView> | null = null;

  private readonly scanFn: ScanProjectFn;
  private readonly logError: (message: string) => void;

  constructor(
    private readonly workspaceRoot: string,
    options?: WorkspaceSnapshotCacheOptions,
  ) {
    this.scanFn = options?.scan ?? scanProject;
    this.debounceMs = options?.debounceMs ?? SNAPSHOT_DEBOUNCE_MS;
    this.logError = options?.logError ?? ((message) => console.error(message));
  }

  private readonly debounceMs: number;

  async getSnapshot(): Promise<SnapshotView> {
    const now = Date.now();
    if (
      this.scan !== null &&
      this.modelRevision !== null &&
      now - this.lastScanFinishedAt < this.debounceMs
    ) {
      return {
        scan: this.scan,
        modelRevision: this.modelRevision,
        stale: false,
      };
    }

    if (!this.scanInFlight) {
      this.scanInFlight = this.performScan().finally(() => {
        this.scanInFlight = null;
      });
    }

    return this.scanInFlight;
  }

  private async performScan(): Promise<SnapshotView> {
    try {
      const fresh = await this.scanFn(path.resolve(this.workspaceRoot));
      this.scan = fresh;
      this.modelRevision = computeModelRevision(fresh);
      this.lastScanFinishedAt = Date.now();
      return {
        scan: fresh,
        modelRevision: this.modelRevision,
        stale: false,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (this.scan !== null && this.modelRevision !== null) {
        this.logError(`jmix-navigator-mcp: scan failed, serving cached snapshot: ${message}`);
        return {
          scan: this.scan,
          modelRevision: this.modelRevision,
          stale: true,
        };
      }
      throw err;
    }
  }
}