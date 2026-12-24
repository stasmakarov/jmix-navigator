import {
  buildEntitySliceByModule,
  buildFocusGraph,
  buildGroupedEntityGraph,
  buildUiNavigationMap,
  type BuildEntitySliceResult,
  type BuildGroupedEntityGraphOptions,
  type FocusGraph,
  type GroupedEntityGraph,
  type UiNavigationMap,
} from '@jmix-navigator/core';
import { openAtLocation } from '../commands/open-at-location.js';
import type { ScanService } from '../scan/scan-service.js';
import { getWorkspaceRootPath } from '../workspace/workspace-root.js';
import { listFocusCandidatesFromScan } from './list-focus-candidates.js';
import { createSimpleEvent } from './simple-event.js';
import type { FocusGraphOptions, JmixNavigatorApi } from './types.js';

export interface Phase4PanelCommands {
  openUiNavigationMap(viewId?: string): Promise<void>;
  openEntitySlice(entityName: string): Promise<void>;
  openTableLens(): Promise<void>;
  openSchemaTimeline(): Promise<void>;
}

export function createJmixNavigatorApi(
  scanService: ScanService,
  extensionVersion: string,
  panels: Phase4PanelCommands,
): { api: JmixNavigatorApi; dispose: () => void } {
  const refreshEmitter = createSimpleEvent<void>();

  const scanSub = scanService.onChange((snap) => {
    if (snap.result) {
      refreshEmitter.fire(undefined);
    }
  });

  function requireScan():
    | { root: string; result: NonNullable<ReturnType<ScanService['getSnapshot']>['result']> }
    | undefined {
    const snap = scanService.getSnapshot();
    const root = snap.workspaceRoot || getWorkspaceRootPath();
    if (!root || !snap.result) {
      return undefined;
    }
    return { root, result: snap.result };
  }

  const api: JmixNavigatorApi = {
    apiVersion: 1,
    extensionVersion,

    getWorkspaceRoot(): string | undefined {
      const snap = scanService.getSnapshot();
      return snap.workspaceRoot || getWorkspaceRootPath();
    },

    async getFocusGraph(centerId: string, options?: FocusGraphOptions): Promise<FocusGraph | undefined> {
      const ctx = requireScan();
      if (!ctx) {
        return undefined;
      }
      const merged: FocusGraphOptions = {
        excludeWildcardRoles: true,
        workspaceRoot: ctx.root,
        respectCursorIgnore: true,
        ...options,
      };
      const built = buildFocusGraph(ctx.result, centerId, merged);
      return built.status === 'ok' ? built.graph : undefined;
    },

    async getUiNavigationMap(): Promise<UiNavigationMap | undefined> {
      const ctx = requireScan();
      if (!ctx) {
        return undefined;
      }
      return buildUiNavigationMap(ctx.root, ctx.result, { respectCursorIgnore: true });
    },

    async getEntitySlice(entityName: string): Promise<BuildEntitySliceResult | undefined> {
      const ctx = requireScan();
      if (!ctx) {
        return undefined;
      }
      return buildEntitySliceByModule(ctx.result, entityName, {
        workspaceRoot: ctx.root,
        respectCursorIgnore: true,
      });
    },

    async getGroupedEntityGraph(
      options?: BuildGroupedEntityGraphOptions,
    ): Promise<GroupedEntityGraph | undefined> {
      const ctx = requireScan();
      if (!ctx) {
        return undefined;
      }
      return buildGroupedEntityGraph(ctx.result, {
        workspaceRoot: ctx.root,
        respectCursorIgnore: true,
        ...options,
      });
    },

    async listFocusCandidates() {
      const ctx = requireScan();
      if (!ctx) {
        return [];
      }
      return listFocusCandidatesFromScan(ctx.result);
    },

    async openSourceLocation(relativePath: string, line?: number): Promise<void> {
      await openAtLocation({ file: relativePath, line: line ?? 1 });
    },

    openUiNavigationMap(viewId?: string): Promise<void> {
      return panels.openUiNavigationMap(viewId);
    },

    openEntitySlice(entityName: string): Promise<void> {
      return panels.openEntitySlice(entityName);
    },

    onDidRefreshModel: refreshEmitter.event,
  };

  return {
    api,
    dispose: () => {
      scanSub.dispose();
      refreshEmitter.dispose();
    },
  };
}