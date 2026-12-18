import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import { SCHEMA_VERSION } from '@jmix-navigator/core';

import { buildMcpEnvelope } from './envelope.js';
import { mcpToolError } from './tool-result.js';
import { WorkspaceSnapshotCache } from './snapshot-cache.js';
import { runFindEntity } from './tools/find-entity.js';
import { runGetEntityContext } from './tools/get-entity-context.js';
import { runGetViewContext } from './tools/get-view-context.js';
import { runRolesForEntity } from './tools/roles-for-entity.js';
import { runRolesForView } from './tools/roles-for-view.js';
import { runViewsForEntity } from './tools/views-for-entity.js';

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true as const,
  openWorldHint: false as const,
};

export interface CreateJmixNavigatorMcpServerOptions {
  /** Overrides default snapshot cache (tests). */
  snapshot?: WorkspaceSnapshotCache;
}

export function createJmixNavigatorMcpServer(
  workspaceRoot: string,
  options?: CreateJmixNavigatorMcpServerOptions,
): McpServer {
  const snapshot = options?.snapshot ?? new WorkspaceSnapshotCache(workspaceRoot);

  const server = new McpServer(
    { name: 'jmix-navigator', version: '0.1.0' },
    {
      capabilities: { tools: {} },
      instructions:
        'Read-only Jmix project facts from disk: entities, views, roles, and context bundles with the same hygiene as the Jmix Navigator CLI.',
    },
  );

  const scanFailureResult = (message: string): CallToolResult => {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: null,
      truncated: false,
      stale: false,
      data: null,
    });
    return mcpToolError(envelope, `Scan failed: ${message}`, workspaceRoot);
  };

  const withSnapshot = async (
    run: (view: Awaited<ReturnType<WorkspaceSnapshotCache['getSnapshot']>>) => CallToolResult,
  ): Promise<CallToolResult> => {
    try {
      const view = await snapshot.getSnapshot();
      return run(view);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return scanFailureResult(message);
    }
  };

  server.registerTool(
    'find_entity',
    {
      description:
        'Search Jmix entities by name, entity name prefix, or FQN. Returns candidates with source locations and resolution state; ambiguous short names are not auto-resolved.',
      inputSchema: {
        query: z.string().min(1).describe('Entity name, Jmix entity name, or FQN'),
        module: z.string().optional().describe('Gradle module name filter'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Max candidates (default 20, max 100)'),
        exact: z.boolean().optional().describe('Case-sensitive whole-field match'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) =>
        runFindEntity(view, args, workspaceRoot),
      ),
  );

  server.registerTool(
    'views_for_entity',
    {
      description:
        'List Flow UI views linked to an entity (list/detail/read/lookup/uses) with controller, descriptor, route evidence and provenance.',
      inputSchema: {
        target: z
          .string()
          .min(1)
          .describe('Entity node id, FQN, Jmix entity name, or simple class name'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Max views (default 50, max 200)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runViewsForEntity(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_view_context',
    {
      description:
        'Export view passport JSON and Markdown (data containers, roles, menu, diagnostics) with the same hygiene as `jmix-navigator context view`.',
      inputSchema: {
        target: z
          .string()
          .min(1)
          .describe('View node id, view id, controller FQN, or simple controller class name'),
        maxChars: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('Cap Markdown body in the response'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runGetViewContext(view, args, workspaceRoot)),
  );

  server.registerTool(
    'roles_for_entity',
    {
      description:
        'Resource roles whose entity or attribute policies apply to the target entity (explicit or wildcard *). Source-level grants only — not effective runtime user permissions.',
      inputSchema: {
        target: z
          .string()
          .min(1)
          .describe('Entity node id, FQN, Jmix entity name, or simple class name'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Max roles (default 50, max 200)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runRolesForEntity(view, args, workspaceRoot)),
  );

  server.registerTool(
    'roles_for_view',
    {
      description:
        'Roles granting view policies for the target screen (explicit view id or wildcard *), with menu items pointing at the view. Not effective runtime user permissions.',
      inputSchema: {
        target: z
          .string()
          .min(1)
          .describe('View node id, view id, controller FQN, or simple controller class name'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Max roles (default 50, max 200)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runRolesForView(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_entity_context',
    {
      description:
        'Export entity card JSON and Markdown (attributes, views, roles, messages, gaps) with .cursorignore filtering and secret masking.',
      inputSchema: {
        target: z
          .string()
          .min(1)
          .describe('Entity node id, FQN, Jmix entity name, or simple class name'),
        maxChars: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('Cap Markdown body in the response'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) =>
        runGetEntityContext(view, args, workspaceRoot),
      ),
  );

  return server;
}