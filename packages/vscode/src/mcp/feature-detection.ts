import * as vscode from 'vscode';

import { getCursorMcpApi } from './mcp-runtime.js';

export function hasVsCodeMcpDefinitionProviderApi(): boolean {
  // `vscode.lm` does not exist before VS Code 1.90 (engines allow ^1.85.0).
  const lm = (vscode as unknown as Record<string, unknown>)['lm'] as
    | { registerMcpServerDefinitionProvider?: unknown }
    | undefined;
  return typeof lm?.registerMcpServerDefinitionProvider === 'function';
}

export function shouldUseCursorMcpExtensionApi(): boolean {
  return getCursorMcpApi() !== undefined;
}

export function shouldUseVsCodeMcpDefinitionProvider(): boolean {
  if (shouldUseCursorMcpExtensionApi()) {
    return false;
  }
  return hasVsCodeMcpDefinitionProviderApi();
}