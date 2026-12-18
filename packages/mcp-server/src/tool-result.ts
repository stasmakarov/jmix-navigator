import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

import type { McpToolEnvelope } from './envelope.js';
import { envelopeToStructuredContent } from './envelope.js';
import { assertNoWorkspacePathLeak } from './privacy.js';

export function mcpToolSuccess(
  envelope: McpToolEnvelope,
  text: string,
  workspaceRoot: string,
): CallToolResult {
  assertNoWorkspacePathLeak(envelope, workspaceRoot);
  return {
    content: [{ type: 'text', text }],
    structuredContent: envelopeToStructuredContent(envelope),
  };
}

export function mcpToolError(
  envelope: McpToolEnvelope,
  message: string,
  workspaceRoot: string,
): CallToolResult {
  assertNoWorkspacePathLeak(envelope, workspaceRoot);
  return {
    content: [{ type: 'text', text: message }],
    structuredContent: envelopeToStructuredContent(envelope),
    isError: true,
  };
}