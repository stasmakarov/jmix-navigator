import type { ProjectScanResult, SpringConfigIndex } from '@jmix-navigator/core';

import { buildByFeatureTree } from './build-by-feature-tree.js';
import { buildByTypeTree } from './build-by-type-tree.js';
import type { TreeModel, TreeNode } from './types.js';
import type { TreeMode } from './tree-mode.js';

export { ROOT_ID } from './tree-helpers.js';

export interface BuildTreeModelOptions {
  mode?: TreeMode;
  springConfigIndex?: SpringConfigIndex;
}

export function buildTreeModel(
  result: ProjectScanResult,
  options: BuildTreeModelOptions = {},
): TreeModel {
  const mode = options.mode ?? 'type';
  return mode === 'feature'
    ? buildByFeatureTree(result, options)
    : buildByTypeTree(result, options);
}

/** Flat lookup: node id → node (including roots and all descendants). */
export function indexTreeNodes(model: TreeModel): Map<string, TreeNode> {
  const byId = new Map<string, TreeNode>();
  for (const root of model.roots) {
    byId.set(root.id, root);
  }
  for (const children of model.childrenByParentId.values()) {
    for (const child of children) {
      byId.set(child.id, child);
    }
  }
  return byId;
}