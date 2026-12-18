import * as vscode from 'vscode';

import type { CursorMcpExtensionApi } from '../types/vscode.cursor.js';

export function getCursorMcpApi(): CursorMcpExtensionApi | undefined {
  const cursor = Reflect.get(vscode, 'cursor') as
    | { mcp?: CursorMcpExtensionApi }
    | undefined;
  const api = cursor?.mcp;
  if (api && typeof api.registerServer === 'function') {
    return api;
  }
  return undefined;
}