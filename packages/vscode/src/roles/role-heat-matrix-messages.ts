import { toUriJoinSegments } from '../commands/open-at-location-utils.js';

export interface RoleHeatMatrixMessageContext {
  refresh: () => Promise<void>;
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
export function isRoleHeatEvidencePathAllowed(file: string): boolean {
  return toUriJoinSegments(file).length > 0;
}

export async function handleRoleHeatMatrixMessage(
  msg: unknown,
  ctx: RoleHeatMatrixMessageContext,
): Promise<boolean> {
  if (!isRecord(msg) || typeof msg.type !== 'string') {
    return false;
  }

  switch (msg.type) {
    case 'refresh':
      await ctx.refresh();
      return true;
    case 'openLocation': {
      const file = typeof msg.file === 'string' ? msg.file : '';
      const line = parseLine(msg.line);
      if (!file || !isRoleHeatEvidencePathAllowed(file)) {
        return true;
      }
      await ctx.openAtLocation(file, line);
      return true;
    }
    default:
      return false;
  }
}