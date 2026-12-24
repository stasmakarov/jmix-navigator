import type { NavigationEntry, NavigationTarget } from './navigation-history.js';
import type { TreeNode } from './tree/types.js';
export interface OpenAtLocationHistoryHint {
    id: string;
    kind: string;
    label: string;
    treeNodeId?: string;
}
export declare function navigationTargetFromOpenLocation(file: string, line: number, treeNodeId?: string): NavigationTarget;
export declare function navigationEntryFromOpenLocationHint(hint: OpenAtLocationHistoryHint, file: string, line: number): NavigationEntry;
export declare function navigationEntryForEntityCard(entityId: string, label: string, treeNodeId?: string): NavigationEntry;
/** Derive a stable logical id for a navigable tree node. */
export declare function logicalObjectIdFromTreeNode(node: TreeNode): string;
export declare function openAtLocationHistoryHintFromTreeNode(node: TreeNode): OpenAtLocationHistoryHint | undefined;
export declare function navigationEntryFromTreeNode(node: TreeNode): NavigationEntry | undefined;
//# sourceMappingURL=navigation-entry.d.ts.map