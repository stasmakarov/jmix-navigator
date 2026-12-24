import type { JmixNavigatorApi } from 'jmix-navigator/api';
import * as vscode from 'vscode';

export const JMIX_NAVIGATOR_EXTENSION_ID = 'stasmakarov.jmix-navigator';

export async function resolveJmixNavigatorApi(): Promise<JmixNavigatorApi | undefined> {
  const ext = vscode.extensions.getExtension<JmixNavigatorApi>(JMIX_NAVIGATOR_EXTENSION_ID);
  if (!ext) {
    void vscode.window.showErrorMessage(
      'Jmix Navigator (stasmakarov.jmix-navigator) is not installed. Install it to use StarTree.',
    );
    return undefined;
  }
  if (!ext.isActive) {
    try {
      await ext.activate();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      void vscode.window.showErrorMessage(`Failed to activate Jmix Navigator: ${msg}`);
      return undefined;
    }
  }
  const api = ext.exports;
  if (!api || api.apiVersion !== 1) {
    void vscode.window.showErrorMessage(
      'Jmix Navigator extension API is unavailable or incompatible. Update Jmix Navigator.',
    );
    return undefined;
  }
  return api;
}