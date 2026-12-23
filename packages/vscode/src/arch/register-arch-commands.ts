import fs from 'node:fs';
import path from 'node:path';

import {
  analyzeModuleMap,
  buildOwnershipIndex,
  buildServicesIndex,
  generateArchConfigDraft,
  getServiceContext,
  readArchConfigFromWorkspace,
  runArchitectureDiagnostics,
} from '@jmix-navigator/core';
import * as vscode from 'vscode';

import type { ScanService } from '../scan/scan-service.js';
import {
  ARCH_CONFIG_FILE_NAME,
  JMIX_PROJECT_MAP_GENERATOR_ID,
  JMIX_PROJECT_MAP_RULE_REL,
} from './constants.js';
import { buildCursorRulesMapFile } from './cursor-rules-export.js';
import { formatRestructuringPlanMarkdown } from './restructuring-plan.js';
import { decideManagedRuleOverwrite } from './rule-file-overwrite.js';
import { formatServiceContextMarkdown } from './format-service-context.js';
import { ServiceContextPanelManager } from './service-context-panel-manager.js';

export interface RegisterArchCommandsDeps {
  scanService: ScanService;
  getWorkspaceRoot: () => string | undefined;
  openAtLocation: (file: string, line: number) => Promise<void>;
  extensionUri: vscode.Uri;
}

export function registerArchCommands(
  deps: RegisterArchCommandsDeps,
): { disposables: vscode.Disposable[]; serviceContextManager: ServiceContextPanelManager } {
  const disposables: vscode.Disposable[] = [];
  const serviceContextManager = new ServiceContextPanelManager(deps.extensionUri, deps.openAtLocation);

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.generateArchConfigDraft', async () => {
      const root = deps.getWorkspaceRoot();
      const snap = deps.scanService.getSnapshot();
      if (!root || !snap.result?.jmix.isJmixProject) {
        void vscode.window.showWarningMessage('Jmix Navigator: open a Jmix workspace to draft architecture config.');
        return;
      }
      const configPath = path.join(root, ARCH_CONFIG_FILE_NAME);
      if (fs.existsSync(configPath)) {
        const overwrite = await vscode.window.showWarningMessage(
          `${ARCH_CONFIG_FILE_NAME} already exists. Open a draft preview without overwriting?`,
          { modal: true },
          'Preview draft',
          'Cancel',
        );
        if (overwrite !== 'Preview draft') {
          return;
        }
      }
      const moduleMap = await analyzeModuleMap(root, { respectCursorIgnore: true });
      const draft = generateArchConfigDraft({
        workspaceRoot: root,
        moduleMap,
        model: snap.result,
      });
      const header = draft.inferred
        ? `# Inferred architecture config (review before saving as ${ARCH_CONFIG_FILE_NAME})\n\n`
        : '';
      const notes = draft.notes.map((n) => `> ${n}`).join('\n');
      const body = `${header}${notes}\n\n---\n\n${draft.yaml}`;
      const doc = await vscode.workspace.openTextDocument({ language: 'yaml', content: body });
      await vscode.window.showTextDocument(doc, { preview: true });
      const save = await vscode.window.showInformationMessage(
        `Save generated YAML as ${ARCH_CONFIG_FILE_NAME}?`,
        { modal: true },
        'Save as jmix-navigator.yml',
        'Keep preview',
      );
      if (save !== 'Save as jmix-navigator.yml') {
        return;
      }
      if (fs.existsSync(configPath)) {
        const confirm = await vscode.window.showWarningMessage(
          `${ARCH_CONFIG_FILE_NAME} exists. Overwrite after explicit confirmation?`,
          { modal: true },
          'Overwrite',
          'Cancel',
        );
        if (confirm !== 'Overwrite') {
          return;
        }
      }
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }
      const uri = vscode.Uri.joinPath(folder.uri, ARCH_CONFIG_FILE_NAME);
      await vscode.workspace.fs.writeFile(uri, Buffer.from(draft.yaml, 'utf8'));
      void vscode.window.showInformationMessage(`Wrote ${ARCH_CONFIG_FILE_NAME}`);
      await deps.scanService.refresh(root);
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.exportCursorRulesMap', async () => {
      const root = deps.getWorkspaceRoot();
      const snap = deps.scanService.getSnapshot();
      if (!root || !snap.result) {
        void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
        return;
      }
      const moduleMap = await analyzeModuleMap(root, { respectCursorIgnore: true });
      const archConfig = readArchConfigFromWorkspace(root, { moduleMap, respectCursorIgnore: true });
      const architecture = archConfig.config
        ? runArchitectureDiagnostics(root, snap.result, moduleMap, archConfig, {
            respectCursorIgnore: true,
          })
        : undefined;
      const next = buildCursorRulesMapFile({
        scan: snap.result,
        workspaceRoot: root,
        moduleMap,
        archConfig,
        architecture,
      });
      const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: next });
      await vscode.window.showTextDocument(doc, { preview: true });
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }
      const uri = vscode.Uri.joinPath(folder.uri, ...JMIX_PROJECT_MAP_RULE_REL.split('/'));
      let existing: string | undefined;
      try {
        const buf = await vscode.workspace.fs.readFile(uri);
        existing = Buffer.from(buf).toString('utf8');
      } catch {
        existing = undefined;
      }
      const decision = decideManagedRuleOverwrite(existing, JMIX_PROJECT_MAP_GENERATOR_ID);
      if (decision.action === 'abort') {
        void vscode.window.showWarningMessage(
          `${JMIX_PROJECT_MAP_RULE_REL} was edited manually. Use the preview or delete the file before saving.`,
        );
        return;
      }
      const save = await vscode.window.showInformationMessage(
        `Save to ${JMIX_PROJECT_MAP_RULE_REL}?`,
        { modal: true },
        'Save',
        'Cancel',
      );
      if (save !== 'Save') {
        return;
      }
      const dirUri = vscode.Uri.joinPath(folder.uri, '.cursor', 'rules');
      try {
        await vscode.workspace.fs.createDirectory(dirUri);
      } catch {
        /* exists */
      }
      await vscode.workspace.fs.writeFile(uri, Buffer.from(next, 'utf8'));
      void vscode.window.showInformationMessage(`Wrote ${JMIX_PROJECT_MAP_RULE_REL}`);
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.openRestructuringPlan', async () => {
      const root = deps.getWorkspaceRoot();
      const snap = deps.scanService.getSnapshot();
      if (!root || !snap.result?.jmix.isJmixProject) {
        void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
        return;
      }
      const moduleMap = await analyzeModuleMap(root, { respectCursorIgnore: true });
      const archConfig = readArchConfigFromWorkspace(root, { moduleMap, respectCursorIgnore: true });
      const architecture = runArchitectureDiagnostics(root, snap.result, moduleMap, archConfig, {
        respectCursorIgnore: true,
      });
      const ownership = archConfig.config
        ? buildOwnershipIndex(snap.result, moduleMap, archConfig.config)
        : undefined;
      const md = formatRestructuringPlanMarkdown({
        scan: snap.result,
        moduleMap,
        ownership,
        architecture,
      });
      const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: md });
      const editor = await vscode.window.showTextDocument(doc, { preview: true });
      try {
        await vscode.commands.executeCommand('markdown.showPreview', editor.document.uri);
      } catch {
        /* preview optional */
      }
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.openServiceContext', async (beanIdArg?: unknown) => {
      const root = deps.getWorkspaceRoot();
      const snap = deps.scanService.getSnapshot();
      if (!root || !snap.result) {
        void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
        return;
      }
      const index = buildServicesIndex(root, snap.result, { respectCursorIgnore: true });
      let beanId = typeof beanIdArg === 'string' ? beanIdArg : undefined;
      if (!beanId) {
        const pick = await vscode.window.showQuickPick(
          index.beans.map((e) => ({
            label: e.bean.fqn,
            description: e.bean.beanName ?? e.bean.name,
            beanId: e.bean.id,
          })),
          { placeHolder: 'Select Spring bean / service' },
        );
        beanId = pick?.beanId;
      }
      if (!beanId) {
        return;
      }
      const ctx = getServiceContext(index, beanId);
      if (!ctx) {
        void vscode.window.showWarningMessage(`No service context for ${beanId}`);
        return;
      }
      const md = formatServiceContextMarkdown(ctx);
      const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: md });
      await vscode.window.showTextDocument(doc, { preview: false });
      await serviceContextManager.reveal(ctx);
    }),
  );

  disposables.push(serviceContextManager);

  return { disposables, serviceContextManager };
}