import { toUriJoinSegments } from '../commands/open-at-location-utils.js';

export interface ModuleMapMessageContext {
  refresh: () => Promise<void>;
  copyMermaid: (collapseStarters: boolean) => Promise<void>;
  openMermaidDocument: (collapseStarters: boolean) => Promise<void>;
  openAtLocation: (file: string, line: number) => Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

function parseLine(line: unknown): number {
  if (typeof line !== 'number' || !Number.isFinite(line)) {
    return 1;
  }
  return Math.max(1, Math.floor(line));
}

/** Rejects paths that escape the workspace via `..` or drive-absolute segments. */
export function isEvidencePathAllowed(file: string): boolean {
  return toUriJoinSegments(file).length > 0;
}

export async function handleModuleMapMessage(
  msg: unknown,
  ctx: ModuleMapMessageContext,
): Promise<boolean> {
  if (!isRecord(msg) || typeof msg.type !== 'string') {
    return false;
  }

  switch (msg.type) {
    case 'refresh':
      await ctx.refresh();
      return true;
    case 'copyMermaid': {
      const collapse = msg.collapseStarters === true;
      await ctx.copyMermaid(collapse);
      return true;
    }
    case 'openMermaidDocument': {
      const collapse = msg.collapseStarters === true;
      await ctx.openMermaidDocument(collapse);
      return true;
    }
    case 'openLocation': {
      const file = typeof msg.file === 'string' ? msg.file : '';
      const line = parseLine(msg.line);
      if (!file || !isEvidencePathAllowed(file)) {
        return true;
      }
      await ctx.openAtLocation(file, line);
      return true;
    }
    default:
      return false;
  }
}