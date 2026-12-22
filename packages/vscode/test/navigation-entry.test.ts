import { describe, expect, it } from 'vitest';

import {
  logicalObjectIdFromTreeNode,
  navigationEntryFromTreeNode,
  openAtLocationHistoryHintFromTreeNode,
} from '../src/navigation-entry.js';
import type { EntityTreeNode, ViewTreeNode } from '../src/tree/types.js';

describe('navigation-entry from tree nodes', () => {
  it('builds entity logical id and history hint', () => {
    const node: EntityTreeNode = {
      id: 'tree:entity:ent1',
      kind: 'entity',
      entityId: 'ent1',
      contextValue: 'jmixEntity',
      label: 'Order',
      location: { file: 'src/Order.java', line: 12 },
    };
    expect(logicalObjectIdFromTreeNode(node)).toBe('entity:ent1');
    const hint = openAtLocationHistoryHintFromTreeNode(node);
    expect(hint).toEqual({
      id: 'entity:ent1',
      kind: 'entity',
      label: 'Order',
      treeNodeId: 'tree:entity:ent1',
    });
    const entry = navigationEntryFromTreeNode(node);
    expect(entry?.target).toEqual({
      kind: 'location',
      file: 'src/Order.java',
      line: 12,
      treeNodeId: 'tree:entity:ent1',
    });
  });

  it('uses view id for view nodes', () => {
    const node: ViewTreeNode = {
      id: 'tree:view:global:v1',
      kind: 'view',
      viewId: 'Order.list',
      contextValue: 'jmixView',
      label: 'Order.list',
      location: { file: 'src/OrderList.java', line: 3 },
    };
    expect(logicalObjectIdFromTreeNode(node)).toBe('view:Order.list');
  });
});