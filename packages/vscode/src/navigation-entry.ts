import type { NavigationEntry, NavigationTarget } from './navigation-history.js';
import type { TreeNode } from './tree/types.js';

export interface OpenAtLocationHistoryHint {
  id: string;
  kind: string;
  label: string;
  treeNodeId?: string;
}

export function navigationTargetFromOpenLocation(
  file: string,
  line: number,
  treeNodeId?: string,
): NavigationTarget {
  return { kind: 'location', file, line, treeNodeId };
}

export function navigationEntryFromOpenLocationHint(
  hint: OpenAtLocationHistoryHint,
  file: string,
  line: number,
): NavigationEntry {
  return {
    id: hint.id,
    kind: hint.kind,
    label: hint.label,
    target: navigationTargetFromOpenLocation(file, line, hint.treeNodeId),
  };
}

export function navigationEntryForEntityCard(
  entityId: string,
  label: string,
  treeNodeId?: string,
): NavigationEntry {
  return {
    id: `entity:${entityId}`,
    kind: 'entity',
    label,
    target: { kind: 'entityCard', entityId, treeNodeId },
  };
}

function readStringField(node: TreeNode, key: string): string | undefined {
  if (key in node) {
    const v = (node as unknown as Record<string, unknown>)[key];
    return typeof v === 'string' ? v : undefined;
  }
  return undefined;
}

/** Derive a stable logical id for a navigable tree node. */
export function logicalObjectIdFromTreeNode(node: TreeNode): string {
  const entityId = readStringField(node, 'entityId');
  if (entityId) {
    return `entity:${entityId}`;
  }
  const viewId = readStringField(node, 'viewId');
  if (viewId) {
    return `view:${viewId}`;
  }
  const enumId = readStringField(node, 'enumId');
  if (enumId) {
    return `enum:${enumId}`;
  }
  const roleId = readStringField(node, 'roleId');
  if (roleId) {
    return `role:${roleId}`;
  }
  return `tree:${node.id}`;
}

export function openAtLocationHistoryHintFromTreeNode(node: TreeNode): OpenAtLocationHistoryHint | undefined {
  if (!node.location) {
    return undefined;
  }
  return {
    id: logicalObjectIdFromTreeNode(node),
    kind: node.kind,
    label: node.label,
    treeNodeId: node.id,
  };
}

export function navigationEntryFromTreeNode(node: TreeNode): NavigationEntry | undefined {
  if (!node.location) {
    return undefined;
  }
  const hint = openAtLocationHistoryHintFromTreeNode(node);
  if (!hint) {
    return undefined;
  }
  return navigationEntryFromOpenLocationHint(hint, node.location.file, node.location.line);
}