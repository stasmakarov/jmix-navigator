import type { BuildEntitySliceResult, BuildFocusGraphOptions, BuildGroupedEntityGraphOptions, FocusGraph, GroupedEntityGraph, UiNavigationMap } from '@jmix-navigator/core';
import type * as vscode from 'vscode';
/** @deprecated Use core {@link BuildFocusGraphOptions} — alias for companion extensions. */
export type FocusGraphOptions = BuildFocusGraphOptions;
/** @deprecated Use core {@link BuildGroupedEntityGraphOptions}. */
export type GroupedEntityGraphOptions = BuildGroupedEntityGraphOptions;
/** @deprecated Use core {@link BuildEntitySliceResult}. */
export type EntitySliceResult = BuildEntitySliceResult;
export type { FocusGraph, GroupedEntityGraph, UiNavigationMap };
/**
 * Public Extension API for companion extensions (e.g. StarTree).
 * Obtain via `vscode.extensions.getExtension('stasmakarov.jmix-navigator')?.exports` after activation.
 */
export interface JmixNavigatorApi {
    readonly apiVersion: 1;
    readonly extensionVersion: string;
    getWorkspaceRoot(): string | undefined;
    getFocusGraph(centerId: string, options?: FocusGraphOptions): Promise<FocusGraph | undefined>;
    getUiNavigationMap(): Promise<UiNavigationMap | undefined>;
    getEntitySlice(entityName: string): Promise<EntitySliceResult | undefined>;
    getGroupedEntityGraph(options?: GroupedEntityGraphOptions): Promise<GroupedEntityGraph | undefined>;
    listFocusCandidates(): Promise<Array<{
        id: string;
        label: string;
        kind: string;
    }>>;
    openSourceLocation(relativePath: string, line?: number): Promise<void>;
    openUiNavigationMap(viewId?: string): Promise<void>;
    openEntitySlice(entityName: string): Promise<void>;
    readonly onDidRefreshModel: vscode.Event<void>;
}
//# sourceMappingURL=types.d.ts.map