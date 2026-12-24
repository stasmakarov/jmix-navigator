import type { TableLensSummary } from '@jmix-navigator/core';
import type { TableLensDataset, TableLensThemeName } from '@digitilius/tablelens';

export type TableLensExtensionToWebviewMessage =
  | {
      type: 'setData';
      dataset: TableLensDataset;
      summary: TableLensSummary;
      theme: TableLensThemeName;
    }
  | { type: 'setTheme'; theme: TableLensThemeName };

export type TableLensWebviewToExtensionMessage =
  | { type: 'ready' }
  | { type: 'refresh' }
  | { type: 'openLocation'; file: string; line: number };

export function parseTableLensWebviewMessage(raw: unknown): TableLensWebviewToExtensionMessage | undefined {
  if (!raw || typeof raw !== 'object' || !('type' in raw)) {
    return undefined;
  }
  const type = (raw as { type: unknown }).type;
  if (type === 'ready' || type === 'refresh') {
    return { type };
  }
  if (type === 'openLocation') {
    const file = (raw as { file?: unknown }).file;
    const line = (raw as { line?: unknown }).line;
    if (typeof file === 'string' && typeof line === 'number') {
      return { type: 'openLocation', file, line };
    }
  }
  return undefined;
}