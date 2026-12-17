import type { TreeModel, TreeNode } from './types.js';

/** True when the tree should show an expand chevron (non-empty child list only). */
export function nodeHasExpandableChildren(node: TreeNode, model: TreeModel): boolean {
  const children = model.childrenByParentId.get(node.id);
  return children !== undefined && children.length > 0;
}

export function defaultCollapsibleExpanded(node: TreeNode): boolean {
  if (node.kind === 'projectRoot') {
    return true;
  }
  if (
    node.id === 'section:diagnostics' ||
    node.id.startsWith('section:diagnostics') ||
    node.id.endsWith(':consistency') ||
    node.id.endsWith(':scan') ||
    node.id === 'shared:diag:consistency'
  ) {
    return true;
  }
  return false;
}

export type TreeCollapsibleState = 'none' | 'collapsed' | 'expanded';

export function treeCollapsibleState(node: TreeNode, model: TreeModel): TreeCollapsibleState {
  if (!nodeHasExpandableChildren(node, model)) {
    return 'none';
  }
  return defaultCollapsibleExpanded(node) ? 'expanded' : 'collapsed';
}