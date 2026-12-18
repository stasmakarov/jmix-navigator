import { MCP_ENVELOPE_SCHEMA_VERSION } from './constants.js';

export interface McpToolEnvelope<T = unknown> {
  schemaVersion: typeof MCP_ENVELOPE_SCHEMA_VERSION;
  coreSchemaVersion: string;
  modelRevision: string | null;
  snapshotSource: 'disk';
  truncated: boolean;
  stale: boolean;
  data: T;
}

export function buildMcpEnvelope<T>(params: {
  coreSchemaVersion: string;
  modelRevision: string | null;
  truncated: boolean;
  stale: boolean;
  data: T;
}): McpToolEnvelope<T> {
  return {
    schemaVersion: MCP_ENVELOPE_SCHEMA_VERSION,
    coreSchemaVersion: params.coreSchemaVersion,
    modelRevision: params.modelRevision,
    snapshotSource: 'disk',
    truncated: params.truncated,
    stale: params.stale,
    data: params.data,
  };
}

export function envelopeToStructuredContent(
  envelope: McpToolEnvelope,
): Record<string, unknown> {
  return envelope as unknown as Record<string, unknown>;
}