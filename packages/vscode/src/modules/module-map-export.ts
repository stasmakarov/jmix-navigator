import {
  analyzeModuleMap,
  renderModuleMapMermaid,
  type ModuleMapResult,
  type RenderModuleMapMermaidOptions,
} from '@jmix-navigator/core';
import * as vscode from 'vscode';

export function mermaidFromModuleMap(
  map: Pick<ModuleMapResult, 'builds' | 'modules' | 'couplings'>,
  options?: RenderModuleMapMermaidOptions,
): string {
  return renderModuleMapMermaid(
    {
      builds: map.builds,
      modules: map.modules,
      couplings: map.couplings,
    },
    options,
  );
}

export async function analyzeModuleMapForWorkspace(
  workspaceRoot: string,
): Promise<ModuleMapResult> {
  return analyzeModuleMap(workspaceRoot, { respectCursorIgnore: true });
}

export async function pickMermaidExportAction(): Promise<'copy' | 'document' | undefined> {
  const picked = await vscode.window.showQuickPick(
    [
      { label: 'Copy to clipboard', action: 'copy' as const },
      { label: 'Open in untitled .mmd document', action: 'document' as const },
    ],
    { placeHolder: 'Export Module Map (Mermaid)' },
  );
  return picked?.action;
}

export async function deliverMermaidExport(
  mermaid: string,
  action: 'copy' | 'document',
): Promise<void> {
  if (action === 'copy') {
    await vscode.env.clipboard.writeText(mermaid);
    void vscode.window.showInformationMessage('Jmix: Module Map Mermaid copied to clipboard.');
    return;
  }
  const doc = await vscode.workspace.openTextDocument({
    language: 'plaintext',
    content: mermaid,
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}