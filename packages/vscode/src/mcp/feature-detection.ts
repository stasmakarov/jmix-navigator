import * as vscode from 'vscode';

import { getCursorMcpApi } from './mcp-runtime.js';

export function hasVsCodeMcpDefinitionProviderApi(): boolean {
  const lm = vscode.lm as { registerMcpServerDefinitionProvider?: unknown };
  return typeof lm.registerMcpServerDefinitionProvider === 'function';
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