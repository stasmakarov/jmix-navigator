import * as vscode from 'vscode';

import type { JmixNavigatorApi } from '../api/types.js';
import { createJmixNavigatorApi } from '../api/create-jmix-navigator-api.js';
import type { ScanService } from '../scan/scan-service.js';
import { getWorkspaceRootPath } from '../workspace/workspace-root.js';
import { EntitySlicePanelManager } from './entity-slice/entity-slice-panel-manager.js';
import { SchemaTimelinePanelManager } from './schema-timeline/schema-timeline-panel-manager.js';
import { runSearchBusinessTermsCommand } from './search-business-terms.js';
import { TableLensPanelManager } from './table-lens/table-lens-panel-manager.js';
import { UiNavigationPanelManager } from './ui-navigation/ui-navigation-panel-manager.js';

export interface Phase4Registration {
  api: JmixNavigatorApi;
  disposables: vscode.Disposable[];
}

export function registerPhase4Visualizations(
  context: vscode.ExtensionContext,
  scanService: ScanService,
  extensionVersion: string,
  pickEntityName: () => Promise<string | undefined>,
): Phase4Registration {
  const uiNav = new UiNavigationPanelManager(
    context.extensionUri,
    scanService,
    getWorkspaceRootPath,
  );
  const entitySlice = new EntitySlicePanelManager(
    context.extensionUri,
    scanService,
    getWorkspaceRootPath,
  );
  const tableLens = new TableLensPanelManager(
    context.extensionUri,
    scanService,
    getWorkspaceRootPath,
  );
  const schemaTimeline = new SchemaTimelinePanelManager(
    context.extensionUri,
    scanService,
    getWorkspaceRootPath,
  );

  const disposables: vscode.Disposable[] = [
    uiNav,
    entitySlice,
    tableLens,
    schemaTimeline,
    vscode.commands.registerCommand('jmixNavigator.openUiNavigationMap', async (viewId?: unknown) => {
      const id = typeof viewId === 'string' ? viewId : undefined;
      await uiNav.reveal(id);
    }),
    vscode.commands.registerCommand('jmixNavigator.openEntitySlice', async (arg?: unknown) => {
      let name: string | undefined;
      if (typeof arg === 'string') {
        name = arg;
      } else if (arg && typeof arg === 'object' && 'entityName' in arg) {
        const n = (arg as { entityName: unknown }).entityName;
        name = typeof n === 'string' ? n : undefined;
      } else if (arg && typeof arg === 'object' && 'entityId' in arg) {
        const id = (arg as { entityId: unknown }).entityId;
        if (typeof id === 'string') {
          const snap = scanService.getSnapshot();
          const ent = snap.result?.entities.find((e) => e.id === id);
          name = ent?.entityName || ent?.fqn;
        }
      }
      if (!name) {
        name = await pickEntityName();
      }
      if (!name) {
        return;
      }
      await entitySlice.reveal(name);
    }),
    vscode.commands.registerCommand('jmixNavigator.openTableLens', () => tableLens.reveal()),
    vscode.commands.registerCommand('jmixNavigator.openSchemaTimeline', () => schemaTimeline.reveal()),
    vscode.commands.registerCommand('jmixNavigator.searchBusinessTerms', (query?: unknown) =>
      runSearchBusinessTermsCommand(scanService.getSnapshot().result, query),
    ),
  ];

  const { api, dispose: disposeApi } = createJmixNavigatorApi(scanService, extensionVersion, {
    openUiNavigationMap: (viewId) => uiNav.reveal(viewId),
    openEntitySlice: (entityName) => entitySlice.reveal(entityName),
    openTableLens: () => tableLens.reveal(),
    openSchemaTimeline: () => schemaTimeline.reveal(),
  });
  disposables.push({ dispose: disposeApi });

  return { api, disposables };
}