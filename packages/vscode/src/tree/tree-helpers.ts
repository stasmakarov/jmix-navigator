import { stripIdPrefixForDisplay } from '@jmix-navigator/core';

import type { TreeLocation, TreeNode } from './types.js';

export const ROOT_ID = 'jmix:project-root';

export function loc(file: string | undefined, line: number | undefined): TreeLocation | undefined {
  if (!file || line === undefined || line < 1) {
    return undefined;
  }
  return { file, line };
}

export function section(id: string, label: string, iconId?: string): TreeNode {
  return { id, kind: 'section', label, iconId };
}

export function pushChild(
  map: Map<string, TreeNode[]>,
  parentId: string,
  node: TreeNode,
): void {
  const list = map.get(parentId) ?? [];
  list.push(node);
  map.set(parentId, list);
}

/** Prefix for tree node ids when the same fact appears under multiple parents in Feature mode. */
export function treeIdScope(idScope?: string): string {
  return idScope ? `${idScope}:` : '';
}

export function displayId(
  raw: string,
  dominantPrefix: string | undefined,
  fullForTooltip: string,
): { label: string; tooltip: string } {
  return {
    label: stripIdPrefixForDisplay(raw, dominantPrefix),
    tooltip: fullForTooltip,
  };
}

export function noneChild(parentId: string, suffix: string, label = '(none)'): TreeNode {
  return {
    id: `${parentId}:${suffix}`,
    kind: 'message',
    label,
  };
}