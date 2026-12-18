import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

import type { McpToolEnvelope } from './envelope.js';
import { envelopeToStructuredContent } from './envelope.js';
import { redactWorkspacePaths } from './privacy.js';

export function mcpToolSuccess(
  envelope: McpToolEnvelope,
  text: string,
  workspaceRoot: string,
): CallToolResult {
  const safeEnvelope = redactWorkspacePaths(envelope, workspaceRoot);
  const safeText = redactWorkspacePaths(text, workspaceRoot);
  return {
    content: [{ type: 'text', text: safeText }],
    structuredContent: envelopeToStructuredContent(safeEnvelope),
  };
}

export function mcpToolError(
  envelope: McpToolEnvelope,
  message: string,
  workspaceRoot: string,
): CallToolResult {
  const safeEnvelope = redactWorkspacePaths(envelope, workspaceRoot);
  const safeText = redactWorkspacePaths(message, workspaceRoot);
  return {
    content: [{ type: 'text', text: safeText }],
    structuredContent: envelopeToStructuredContent(safeEnvelope),
    isError: true,
  };
}