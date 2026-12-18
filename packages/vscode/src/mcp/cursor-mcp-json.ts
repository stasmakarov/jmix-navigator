import { JMIX_MCP_SERVER_KEY } from './constants.js';

export interface CursorMcpJsonDocument {
  mcpServers?: Record<string, CursorMcpServerEntry>;
  [key: string]: unknown;
}

export interface CursorMcpServerEntry {
  type?: string;
  command?: string;
  args?: string[];
  [key: string]: unknown;
}

export interface JmixMcpJsonEntryInput {
  command: string;
  args: string[];
}

export type ParseMcpJsonResult =
  | { ok: true; value: CursorMcpJsonDocument }
  | { ok: false; error: string };

export function parseCursorMcpJson(raw: string | undefined): ParseMcpJsonResult {
  if (raw === undefined || raw.trim() === '') {
    return { ok: true, value: {} };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Root must be a JSON object' };
    }
    return { ok: true, value: parsed as CursorMcpJsonDocument };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

function entriesEqual(a: CursorMcpServerEntry | undefined, b: CursorMcpServerEntry): boolean {
  return stableStringify(a ?? null) === stableStringify(b);
}

/**
 * Merge the Jmix Navigator stdio entry into `.cursor/mcp.json` content.
 * Preserves unrelated servers and top-level keys; overwrites only `jmix-navigator`.
 */
export function mergeJmixNavigatorIntoMcpJson(
  raw: string | undefined,
  entry: JmixMcpJsonEntryInput,
): { ok: true; content: string; changed: boolean } | { ok: false; error: string } {
  const parsed = parseCursorMcpJson(raw);
  if (!parsed.ok) {
    return parsed;
  }

  const nextEntry: CursorMcpServerEntry = {
    type: 'stdio',
    command: entry.command,
    args: entry.args,
  };

  const existingServers: unknown = parsed.value.mcpServers;
  if (
    existingServers !== undefined &&
    (existingServers === null ||
      typeof existingServers !== 'object' ||
      Array.isArray(existingServers))
  ) {
    return { ok: false, error: '"mcpServers" must be a JSON object' };
  }
  const servers = { ...((existingServers ?? {}) as Record<string, CursorMcpServerEntry>) };
  const prev = servers[JMIX_MCP_SERVER_KEY];
  const changed = !entriesEqual(prev, nextEntry);
  servers[JMIX_MCP_SERVER_KEY] = nextEntry;

  const document: CursorMcpJsonDocument = {
    ...parsed.value,
    mcpServers: servers,
  };

  return {
    ok: true,
    content: stableStringify(document),
    changed,
  };
}

/** Workspace-relative args use Cursor's `${workspaceFolder}` interpolation. */
export function jmixMcpJsonArgsForWorkspace(cliAbsolutePath: string): string[] {
  return [cliAbsolutePath, '--workspace', '${workspaceFolder}'];
}