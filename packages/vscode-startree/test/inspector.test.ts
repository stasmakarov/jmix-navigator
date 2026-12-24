import { describe, expect, it } from 'vitest';

import { buildInspectorState, firstSelectedNodeId } from '../src/webview/inspector.js';

describe('Poincaré selection → inspector', () => {
  it('reads selectionChange.selection (not ids)', () => {
    expect(firstSelectedNodeId({ selection: ['entity:com.foo.Bar'] })).toBe('entity:com.foo.Bar');
    expect(firstSelectedNodeId({ selection: [] })).toBeUndefined();
  });

  it('opens inspector with metadata and correct action buttons for entity vs view', () => {
    const entity = buildInspectorState('entity:com.foo.Ticket', {
      label: 'Ticket',
      metadata: { kind: 'entity', file: 'Ticket.java', line: 3 },
    });
    expect(entity.visible).toBe(true);
    expect(entity.showEntitySlice).toBe(true);
    expect(entity.showUiNav).toBe(false);
    expect(entity.rows.some(([k]) => k === 'File')).toBe(true);

    const view = buildInspectorState('view:Ticket.detail', {
      label: 'Ticket.detail',
      metadata: { kind: 'view' },
    });
    expect(view.showUiNav).toBe(true);
    expect(view.showEntitySlice).toBe(false);
  });

  it('hides slice/UI nav for menu-item and enum ids', () => {
    const menu = buildInspectorState('menu-item:main', {
      label: 'Main',
      metadata: { kind: 'menu-item' },
    });
    expect(menu.showUiNav).toBe(false);

    const en = buildInspectorState('enum:com.foo.Status', {
      label: 'Status',
      metadata: { kind: 'enum' },
    });
    expect(en.showEntitySlice).toBe(false);
  });

  it('simulates click flow: selection payload opens inspector', () => {
    const nodeId = firstSelectedNodeId({ selection: ['view:Order.list'] });
    expect(nodeId).toBeDefined();
    const state = buildInspectorState(nodeId!, {
      label: 'Order.list',
      metadata: { kind: 'view' },
    });
    expect(state.visible).toBe(true);
    expect(state.nodeId).toBe('view:Order.list');
  });
});