import { SCHEMA_VERSION, type ProjectScanResult } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import type { ScanService, ScanSnapshot } from '../scan/scan-service.js';
import { buildTreeModel, indexTreeNodes } from './build-tree-model.js';
import { resolveTreeIconId } from './node-icons.js';
import { treeCollapsibleState } from './tree-collapsible.js';
import type { TreeMode } from './tree-mode.js';
import { openAtLocationHistoryHintFromTreeNode } from '../navigation-entry.js';
import type { TreeNode } from './types.js';

function emptyScanResult(): ProjectScanResult {
  return {
    schemaVersion: SCHEMA_VERSION,
    workspaceRoot: '',
    jmix: { isJmixProject: false, provenance: [] },
    modules: [],
    entities: [],
    attributes: [],
    relations: [],
    enums: [],
    enumValues: [],
    views: [],
    viewDataContainers: [],
    roles: [],
    roleEntityPolicies: [],
    roleEntityAttributePolicies: [],
    roleViewPolicies: [],
    roleMenuPolicies: [],
    roleSpecificPolicies: [],
    roleJpqlPolicies: [],
    rolePredicatePolicies: [],
    liquibaseChangelogs: [],
    liquibaseChangesets: [],
    liquibaseOperations: [],
    messageBundles: [],
    messageEntries: [],
    menus: [],
    menuItems: [],
    dataRepositories: [],
    fragments: [],
    beans: [],
    endpoints: [],
    dataStores: [],
    buildScripts: [],
    configurationFiles: [],
    styleFiles: [],
    deploymentFiles: [],
    gaps: [],
    unresolved: [],
    conflicts: [],
    diagnostics: [],
  };
}

const OPEN_CMD = 'jmixNavigator.openAtLocation';

export class JmixTreeDataProvider
  implements vscode.TreeDataProvider<TreeNode>, vscode.Disposable
{
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<TreeNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private model = buildTreeModel(emptyScanResult());
  private nodeById = indexTreeNodes(this.model);
  private disposables: vscode.Disposable[] = [];
  private treeMode: TreeMode = 'type';

  constructor(
    scanService: ScanService,
    getTreeMode: () => TreeMode,
  ) {
    this.treeMode = getTreeMode();
    this.disposables.push(
      scanService.onChange((snap) => {
        if (snap.result) {
          this.rebuildModel(snap, getTreeMode);
        } else if (snap.state === 'scanning' || snap.state === 'updating') {
          this.model = {
            roots: [
              {
                id: snap.state === 'scanning' ? 'scanning' : 'updating',
                kind: 'message',
                label: snap.state === 'scanning' ? 'Scanning…' : 'Updating…',
              },
            ],
            childrenByParentId: new Map(),
          };
        } else if (snap.state === 'error') {
          this.model = {
            roots: [
              {
                id: 'scan-error',
                kind: 'message',
                label: `Scan failed: ${snap.error ?? 'unknown error'}`,
              },
            ],
            childrenByParentId: new Map(),
          };
        }
        this.nodeById = indexTreeNodes(this.model);
        this._onDidChangeTreeData.fire(undefined);
      }),
    );
  }

  setTreeMode(mode: TreeMode, snap: ScanSnapshot | undefined): void {
    if (snap?.result) {
      this.rebuildModel(snap, () => mode);
    } else {
      this.treeMode = mode;
    }
    this.nodeById = indexTreeNodes(this.model);
    this._onDidChangeTreeData.fire(undefined);
  }

  private rebuildModel(snap: ScanSnapshot, getTreeMode: () => TreeMode): void {
    this.treeMode = getTreeMode();
    this.model = buildTreeModel(snap.result!, {
      mode: this.treeMode,
      springConfigIndex: snap.springConfigIndex,
    });
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this._onDidChangeTreeData.dispose();
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    const state = treeCollapsibleState(element, this.model);
    const collapsible =
      state === 'expanded'
        ? vscode.TreeItemCollapsibleState.Expanded
        : state === 'collapsed'
          ? vscode.TreeItemCollapsibleState.Collapsed
          : vscode.TreeItemCollapsibleState.None;

    const item = new vscode.TreeItem(element.label, collapsible);
    item.id = element.id;
    item.description = element.description;
    item.tooltip = element.tooltip ?? element.label;
    if (element.contextValue) {
      item.contextValue = element.contextValue;
    }

    const iconId = resolveTreeIconId(element.kind, element.iconId, {
      diagnosticSeverity: element.iconId === 'error' ? 'error' : undefined,
    });
    if (iconId) {
      item.iconPath = new vscode.ThemeIcon(iconId);
    }

    if (element.location) {
      const history = openAtLocationHistoryHintFromTreeNode(element);
      item.command = {
        command: OPEN_CMD,
        title: 'Open',
        arguments: [
          {
            file: element.location.file,
            line: element.location.line,
            ...(history ? { history } : {}),
          },
        ],
      };
    }

    return item;
  }

  getChildren(element?: TreeNode): TreeNode[] {
    if (!element) {
      return this.model.roots;
    }
    return this.model.childrenByParentId.get(element.id) ?? [];
  }

  getNodeById(id: string): TreeNode | undefined {
    return this.nodeById.get(id);
  }

  getEntityIdFromSelection(item: TreeNode | undefined): string | undefined {
    if (!item) {
      return undefined;
    }
    if (item.kind === 'entity' && 'entityId' in item) {
      return item.entityId;
    }
    return undefined;
  }
}