import { describe, expect, it, vi } from 'vitest';

import {
  NAV_CAN_GO_BACK_CONTEXT,
  NAV_CAN_GO_FORWARD_CONTEXT,
  NavigationController,
  type NavigationControllerDeps,
} from '../src/navigation-controller.js';
import type { NavigationEntry } from '../src/navigation-history.js';

function makeEntry(partial: Partial<NavigationEntry> & Pick<NavigationEntry, 'id' | 'label'>): NavigationEntry {
  return {
    kind: 'entity',
    target: { kind: 'entityCard', entityId: partial.id.replace(/^entity:/, '') },
    ...partial,
  };
}

function createController(overrides: Partial<NavigationControllerDeps> = {}) {
  const contextCalls: { key: string; value: unknown }[] = [];
  const deps: NavigationControllerDeps = {
    executeCommand: async (command, key, value) => {
      if (command === 'setContext') {
        contextCalls.push({ key: String(key), value });
      }
    },
    revealEntityCard: vi.fn(),
    openAtLocation: vi.fn(async () => undefined),
    revealTreeNode: vi.fn(async () => undefined),
    showInformationMessage: vi.fn(),
    entityExists: () => true,
    locationReachable: async () => true,
    ...overrides,
  };
  const controller = new NavigationController(deps);
  return { controller, deps, contextCalls };
}

describe('NavigationController', () => {
  it('updates VS Code context keys when history changes', async () => {
    const { controller, contextCalls } = createController();
    await controller.recordEntry(makeEntry({ id: 'entity:a', label: 'A' }));
    await controller.recordEntry(makeEntry({ id: 'entity:b', label: 'B' }));
    expect(contextCalls).toContainEqual({
      key: NAV_CAN_GO_BACK_CONTEXT,
      value: true,
    });
    expect(contextCalls).toContainEqual({
      key: NAV_CAN_GO_FORWARD_CONTEXT,
      value: false,
    });
  });

  it('navigateBack restores entity card without recording', async () => {
    const { controller, deps } = createController();
    await controller.recordEntry(makeEntry({ id: 'entity:a', label: 'A' }));
    await controller.recordEntry(makeEntry({ id: 'entity:b', label: 'B' }));
    await controller.navigateBack();
    expect(deps.revealEntityCard).toHaveBeenCalledWith('a');
    expect(controller.history.current()?.id).toBe('entity:a');
    expect(controller.history.getTrail().entries).toHaveLength(2);
  });

  it('shows info when entity no longer exists', async () => {
    const { controller, deps } = createController({
      entityExists: (id) => id !== 'gone',
    });
    await controller.recordEntry(makeEntry({ id: 'entity:ok', label: 'OK' }));
    await controller.recordEntry({
      id: 'entity:gone',
      kind: 'entity',
      label: 'Missing',
      target: { kind: 'entityCard', entityId: 'gone' },
    });
    await controller.navigateBack();
    await controller.navigateForward();
    expect(deps.showInformationMessage).toHaveBeenCalled();
  });

  it('navigateForward opens location targets', async () => {
    const { controller, deps } = createController();
    await controller.recordEntry({
      id: 'entity:a',
      kind: 'entity',
      label: 'A',
      target: { kind: 'entityCard', entityId: 'a' },
    });
    await controller.recordEntry({
      id: 'view:v',
      kind: 'view',
      label: 'V',
      target: {
        kind: 'location',
        file: 'src/V.java',
        line: 8,
        treeNodeId: 'tree:view:v',
      },
    });
    await controller.navigateBack();
    await controller.navigateForward();
    expect(deps.openAtLocation).toHaveBeenCalledWith({
      file: 'src/V.java',
      line: 8,
    });
    expect(deps.revealTreeNode).toHaveBeenCalledWith('tree:view:v');
  });
});