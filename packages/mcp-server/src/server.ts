import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import { GRAPH_EDGE_KINDS, SCHEMA_VERSION } from '@jmix-navigator/core';

import { buildMcpEnvelope } from './envelope.js';
import { mcpToolError } from './tool-result.js';
import { WorkspaceSnapshotCache } from './snapshot-cache.js';
import { runFindEntity } from './tools/find-entity.js';
import { runGetEntityContext } from './tools/get-entity-context.js';
import { runNeighbors } from './tools/neighbors.js';
import { runPathsBetween } from './tools/paths-between.js';
import { runGetViewContext } from './tools/get-view-context.js';
import { runRolesForEntity } from './tools/roles-for-entity.js';
import { runRolesForView } from './tools/roles-for-view.js';
import { runViewsForEntity } from './tools/views-for-entity.js';
import { runCheckConsistency } from './tools/check-consistency.js';
import { runListUnresolved } from './tools/list-unresolved.js';
import { runListMissingTranslations } from './tools/list-missing-translations.js';
import { runGetEffectiveConfig } from './tools/get-effective-config.js';
import { runListSkills } from './tools/list-skills.js';
import { runLoadSkill } from './tools/load-skill.js';
import { runListTasks } from './tools/list-tasks.js';
import { runGetTask } from './tools/get-task.js';
import { runListTaskTails } from './tools/list-task-tails.js';
import { runGetModuleMap } from './tools/get-module-map.js';
import { runGetArchitectureDiagnostics } from './tools/get-architecture-diagnostics.js';
import { runGetServiceContext } from './tools/get-service-context.js';
import { runGetUiNavigationMap } from './tools/get-ui-navigation-map.js';
import { runGetEntitySlice } from './tools/get-entity-slice.js';
import { runGetEntityErDiagram } from './tools/get-entity-er-diagram.js';
import { runGetGroupedEntityGraph } from './tools/get-grouped-entity-graph.js';
import { runGetFocusGraph } from './tools/get-focus-graph.js';
import { runGetTableLensMetrics } from './tools/get-table-lens-metrics.js';
import { runSearchBusinessTerms } from './tools/search-business-terms.js';
import { runGetSchemaChronology } from './tools/get-schema-chronology.js';
import { runGetSemanticDiff } from './tools/get-semantic-diff.js';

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
        'Read-only Jmix project facts from disk: entities, views, roles, context bundles, and on-demand workspace skills, with the same hygiene as the Jmix Navigator CLI.',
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
    run: (
      view: Awaited<ReturnType<WorkspaceSnapshotCache['getSnapshot']>>,
    ) => CallToolResult | Promise<CallToolResult>,
  ): Promise<CallToolResult> => {
    try {
      const view = await snapshot.getSnapshot();
      return await run(view);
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

  const listPageSchema = {
    limit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .optional()
      .describe('Max items per page (default 50, max 500)'),
    cursor: z
      .string()
      .optional()
      .describe('Opaque pagination cursor from a previous response nextCursor'),
  };

  server.registerTool(
    'check_consistency',
    {
      description:
        'Run read-only consistency diagnostics (same findings as `jmix-navigator check --json`). Never creates fixes or changes files. `unknown` findings mean the scanner could not complete a check — not “no errors”.',
      inputSchema: {
        rules: z
          .array(z.string())
          .optional()
          .describe('Diagnostic rule ids to run (default: all built-in rules)'),
        module: z.string().optional().describe('Gradle module name filter'),
        file: z
          .string()
          .optional()
          .describe('Repo-relative path prefix filter on finding source files'),
        includeScanIssues: z
          .boolean()
          .optional()
          .describe('Include scan gaps, unresolved references, and conflicts in findings'),
        includeArchitecture: z
          .boolean()
          .optional()
          .describe(
            'When true, also attach BP-01…BP-10 architecture findings and role/menu checks under data.architecture',
          ),
        ...listPageSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runCheckConsistency(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_architecture_diagnostics',
    {
      description:
        'Run architecture BP-01…BP-10 diagnostics and role/menu checks (same bundle as `jmix-navigator arch check --json`). Read-only; honors `.cursorignore`; paths are workspace-relative POSIX only.',
      inputSchema: {
        includeRoleMenuChecks: z
          .boolean()
          .optional()
          .describe('Include role/menu policy findings (default true)'),
        includeSuppressed: z
          .boolean()
          .optional()
          .describe('Include suppressed BP findings in data.architecture.suppressed (default true)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runGetArchitectureDiagnostics(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_service_context',
    {
      description:
        'Resolve a Spring bean by id, bean name, or FQN and return injection dependencies (resolved/partial/external/unresolved), known consumers, and partialReasons. Read-only; honors `.cursorignore`.',
      inputSchema: {
        bean: z
          .string()
          .min(1)
          .describe('Bean id, Spring bean name, simple class name, or FQN'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetServiceContext(view, args, workspaceRoot)),
  );

  server.registerTool(
    'list_unresolved',
    {
      description:
        'List unresolved references from the workspace scan (broken refs, missing types, ambiguous symbols) with reasons, optional candidate ids, and source ranges.',
      inputSchema: {
        module: z.string().optional().describe('Gradle module name filter'),
        kind: z
          .string()
          .optional()
          .describe(
            'Reference kind filter: broken-reference | missing-type | missing-resource | unresolved-symbol',
          ),
        ...listPageSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runListUnresolved(view, args, workspaceRoot)),
  );

  server.registerTool(
    'list_missing_translations',
    {
      description:
        'List message keys with missing or empty translations per locale (bundle grid view). Read-only; does not write properties files.',
      inputSchema: {
        module: z.string().optional().describe('Gradle module name filter'),
        bundle: z.string().optional().describe('Bundle logical name or file path substring'),
        locales: z
          .array(z.string())
          .optional()
          .describe(
            'Locales to check (default: jmix.core.available-locales plus locales found in bundle files)',
          ),
        includeEmpty: z
          .boolean()
          .optional()
          .describe('Include whitespace-only values as empty (default true)'),
        ...listPageSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot((view) => runListMissingTranslations(view, args, workspaceRoot)),
  );

  const graphEdgeKindSchema = z.enum(GRAPH_EDGE_KINDS);

  server.registerTool(
    'neighbors',
    {
      description:
        'Graph neighbourhood around a node (entity, view, role, enum, menu item): nodes and connecting edges within depth 1–3. Deterministic ordering; sets truncated when nodeLimit is hit.',
      inputSchema: {
        target: z
          .string()
          .min(1)
          .describe('Node id or symbol (entity FQN/name, view id, role code, etc.)'),
        depth: z
          .number()
          .int()
          .min(1)
          .max(3)
          .optional()
          .describe('Hop depth from center (default 1, max 3)'),
        edgeKinds: z
          .array(graphEdgeKindSchema)
          .optional()
          .describe('Restrict traversal to these edge kinds'),
        direction: z
          .enum(['in', 'out', 'both'])
          .optional()
          .describe('Edge direction relative to center (default both)'),
        nodeLimit: z
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe('Max nodes returned (default 100, max 500)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runNeighbors(view, args, workspaceRoot)),
  );

  server.registerTool(
    'paths_between',
    {
      description:
        'Shortest paths between two graph nodes as edge lists (maxDepth 1–3). Empty paths when disconnected; error on unknown nodes.',
      inputSchema: {
        from: z.string().min(1).describe('Start node id or symbol'),
        to: z.string().min(1).describe('End node id or symbol'),
        maxDepth: z
          .number()
          .int()
          .min(1)
          .max(3)
          .optional()
          .describe('Maximum path length in edges (default 1, max 3)'),
        edgeKinds: z
          .array(graphEdgeKindSchema)
          .optional()
          .describe('Only traverse these edge kinds'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Max paths returned (default 20, max 100)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runPathsBetween(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_effective_config',
    {
      description:
        'Static Spring configuration preview for a module and profile selection: effective properties with winner/override chain, expanded profile groups, unresolved placeholders, unknown sources, and @Profile bean matching. mode is always staticPreview (not runtime Environment).',
      inputSchema: {
        profiles: z
          .array(z.string())
          .optional()
          .describe('Ordered active profile names (first wins for expansion order)'),
        profile: z
          .string()
          .optional()
          .describe('Single profile shorthand (equivalent to one-element profiles)'),
        module: z
          .string()
          .optional()
          .describe('Gradle module short name or module: id (required when ambiguous)'),
        keyPrefix: z.string().optional().describe('Filter properties by key prefix'),
        maskSecrets: z
          .boolean()
          .optional()
          .describe('Apply profile-aware secret masking (default true)'),
        ...listPageSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      withSnapshot(async (view) => runGetEffectiveConfig(view, args, workspaceRoot)),
  );

  server.registerTool(
    'list_skills',
    {
      description:
        'List workspace Agent Skills (SKILL.md directories) as metadata only: id, name, description, workspace-relative path, source, helper files, and provenance. Does not return skill bodies. Empty list when the project has no skills.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe('Case-insensitive substring filter over skill id, name, and description'),
        source: z
          .string()
          .optional()
          .describe('Skill root filter, e.g. .cursor/skills, .claude/skills, .agents/skills, skills'),
        ...listPageSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runListSkills(view, args, workspaceRoot)),
  );

  server.registerTool(
    'load_skill',
    {
      description:
        'Load one workspace skill on demand: SKILL.md body (frontmatter stripped) or a helper file inside that skill folder. Rejects path traversal and unknown ids. Optional maxChars truncates content.',
      inputSchema: {
        id: z.string().min(1).describe('Skill slug / directory id'),
        file: z
          .string()
          .optional()
          .describe('Relative path inside the skill folder (default SKILL.md)'),
        maxChars: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('Cap returned content length; sets truncated when exceeded'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runLoadSkill(view, args, workspaceRoot)),
  );

  const taskStatusSchema = z.enum([
    'todo',
    'in-progress',
    'review',
    'done',
    'done-with-tails',
    'done-no-outcome',
    'hold',
    'dropped',
    'unknown',
  ]);

  server.registerTool(
    'list_tasks',
    {
      description:
        'List task journal markdown files under the workspace tasks directory with computed statuses (same rules as CLI `tasks`). Paths are workspace-relative POSIX only. Honors `.cursorignore` and symlink containment.',
      inputSchema: {
        dir: z
          .string()
          .optional()
          .describe('Tasks directory relative to workspace root (default cursor)'),
        status: z
          .union([taskStatusSchema, z.array(taskStatusSchema)])
          .optional()
          .describe('Filter by one or more task statuses'),
        openOnly: z
          .boolean()
          .optional()
          .describe('When true, exclude tasks with status done or dropped'),
        ...listPageSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runListTasks(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_module_map',
    {
      description:
        'Gradle module coupling map: builds, modules, typed edges, app closures, ambiguous conflicts, and boundary findings (same model as `jmix-navigator map modules --json`). Optional deterministic Mermaid projection. Honors `.cursorignore`; paths are workspace-relative POSIX only.',
      inputSchema: {
        collapseStarters: z
          .boolean()
          .optional()
          .describe('Omit starter-role modules as standalone Mermaid nodes (default false)'),
        includeMermaid: z
          .boolean()
          .optional()
          .describe('Include Mermaid diagram string in data (default true)'),
        includeEvidence: z
          .boolean()
          .optional()
          .describe('Include file/line evidence on edges, couplings, conflicts, and findings (default true)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetModuleMap(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_task',
    {
      description:
        'Load one task journal entry by filename or workspace-relative path under the tasks directory: metadata, computed status, ## Итог (PRs, commits, checklist lines with 1-based line numbers), chain membership, and git changed files (base..branch) when available.',
      inputSchema: {
        file: z
          .string()
          .min(1)
          .describe('Task markdown filename or path relative to workspace / tasks directory'),
        dir: z
          .string()
          .optional()
          .describe('Tasks directory relative to workspace root (default cursor)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetTask(view, args, workspaceRoot)),
  );

  server.registerTool(
    'list_task_tails',
    {
      description:
        'Paginated flat list of open checklist tails (`- [ ]`) from task ## Итог sections (file, title, branch, line, text).',
      inputSchema: {
        dir: z
          .string()
          .optional()
          .describe('Tasks directory relative to workspace root (default cursor)'),
        ...listPageSchema,
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runListTaskTails(view, args, workspaceRoot)),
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

  const projectionFormatSchema = z.enum(['json', 'mermaid']);

  server.registerTool(
    'get_ui_navigation_map',
    {
      description:
        'UI navigation projection: menu → view, view navigations, dialogs, and unreachable view candidates (same model as core buildUiNavigationMap). Honors `.cursorignore`.',
      inputSchema: {
        format: projectionFormatSchema
          .optional()
          .describe('Response shape: json map (default) or include Mermaid diagram'),
        viewId: z
          .string()
          .optional()
          .describe('Keep only edges reachable from this view id (subgraph filter)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetUiNavigationMap(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_entity_slice',
    {
      description:
        'Entity neighbor slice grouped by Gradle module and role (views, menu, roles, beans, Liquibase, SPI). Same model as buildEntitySliceByModule.',
      inputSchema: {
        target: z
          .string()
          .min(1)
          .describe('Entity node id, FQN, Jmix entity name, or simple class name'),
        format: projectionFormatSchema
          .optional()
          .describe('json slice (default) or include Mermaid module-group diagram'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetEntitySlice(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_entity_er_diagram',
    {
      description:
        'Mermaid ER diagram for an entity and related entities within hop depth (renderEntityErMermaid). Read-only.',
      inputSchema: {
        entityName: z
          .string()
          .min(1)
          .describe('Entity node id, FQN, Jmix entity name, or simple class name'),
        depth: z
          .number()
          .int()
          .min(1)
          .max(3)
          .optional()
          .describe('Relation hop depth from center entity (default 1, max 3)'),
        interModuleOnly: z
          .boolean()
          .optional()
          .describe('Only include cross-module relations in the diagram'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetEntityErDiagram(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_grouped_entity_graph',
    {
      description:
        'Module-grouped entity relation graph with optional inter-module-only filter and size caps (buildGroupedEntityGraph).',
      inputSchema: {
        interModuleOnly: z.boolean().optional().describe('Only cross-module entity edges'),
        maxDepth: z.number().int().min(1).max(3).optional().describe('Traversal depth cap'),
        maxNodes: z
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe('Max graph nodes (default core cap)'),
        maxEdges: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .optional()
          .describe('Max graph edges (default core cap)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetGroupedEntityGraph(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_focus_graph',
    {
      description:
        'Focus neighbourhood around a graph node (entity, view, role, etc.) with wildcard roles hidden by default.',
      inputSchema: {
        centerId: z.string().min(1).describe('Center node id or symbol'),
        hops: z.union([z.literal(1), z.literal(2)]).optional().describe('Hop depth (default 1)'),
        maxNodes: z
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe('Max nodes in the focus graph'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetFocusGraph(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_table_lens_metrics',
    {
      description:
        'Table lens metrics over entities and views (size, coupling, anomalies) from buildTableLensMetrics.',
      inputSchema: {
        kind: z.enum(['entity', 'view']).optional().describe('Return only entity or view rows'),
        sortBy: z
          .string()
          .optional()
          .describe('Sort key for rows (e.g. loc, viewCount, findingCount)'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe('Cap returned rows (may set truncated)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetTableLensMetrics(view, args, workspaceRoot)),
  );

  server.registerTool(
    'search_business_terms',
    {
      description:
        'Search messages, entities, views, menus, roles, beans, and tables by business-facing text (searchBusinessTerms).',
      inputSchema: {
        query: z.string().min(1).describe('Search query'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Max hits (default core limit)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runSearchBusinessTerms(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_schema_chronology',
    {
      description:
        'Liquibase schema chronology: tables, ordered changesets, and entity column gaps (buildSchemaChronology).',
      inputSchema: {
        table: z.string().optional().describe('Case-insensitive table name filter'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe('Cap tables, changesets per table, and ordered list (default 100)'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetSchemaChronology(view, args, workspaceRoot)),
  );

  server.registerTool(
    'get_semantic_diff',
    {
      description:
        'Semantic diff between git refs (entities, views, roles, menu, Liquibase, services). Markdown default; uses workspace scan for HEAD when headRef omitted.',
      inputSchema: {
        baseRef: z.string().min(1).describe('Base git ref (commit, branch, tag)'),
        headRef: z.string().optional().describe('Head git ref (default: working tree / HEAD)'),
        format: z
          .enum(['markdown', 'json'])
          .optional()
          .describe('Markdown report (default) or structured JSON diff'),
        maxChars: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('Cap Markdown body length in the response'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => withSnapshot((view) => runGetSemanticDiff(view, args, workspaceRoot)),
  );

  return server;
}