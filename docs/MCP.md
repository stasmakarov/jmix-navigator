# Read-only MCP server (`jmix-navigator-mcp`)

Stdio MCP server that exposes the same Jmix scan model, queries, and entity context export as the [headless CLI](CLI.md) and VS Code extension. It is read-only: no file writes, shell, or Gradle execution.

## Build

From the monorepo root:

```bash
npm ci
npm run build
```

The server entrypoint is `packages/mcp-server/dist/cli.js` (npm package `@jmix-navigator/mcp-server`, binary `jmix-navigator-mcp`).

## Run locally

```bash
node packages/mcp-server/dist/cli.js --workspace /path/to/jmix-project
```

Required flag:

| Option | Description |
|--------|-------------|
| `--workspace <path>` | Jmix workspace root (resolved with `realpath`, must be a directory) |

MCP JSON-RPC is written **only to stdout**. Logs and errors use **stderr**.

## Editor auto-registration (VS Code / Cursor)

Installing the **Jmix Navigator** VS Code extension bundles this MCP server (`dist/mcp-server/cli.js` inside the VSIX). When `jmixNavigator.mcp.enabled` is `true` (default), the extension registers the server for workspace folders that look like Jmix Gradle projects (`io.jmix` plugin), with no manual `mcp.json` editing.

| Host | Mechanism |
|------|-----------|
| **VS Code** | `vscode.lm.registerMcpServerDefinitionProvider` (see `contributes.mcpServerDefinitionProviders` with id `jmixNavigator`). Older builds without this API skip registration safely. |
| **Cursor** | `vscode.cursor.mcp.registerServer()` when the Cursor extension API is present at runtime. |
| **Cursor fallback** | Command **Jmix Navigator: Configure MCP for Cursor** merges an entry into the workspace `.cursor/mcp.json` (preserves other servers). |

The child process is started with:

- **Command**: `node` on `PATH`, unless `process.execPath` is already a Node binary (then that path is used). Electron app binaries (`Code`, `Cursor`, …) are not used as the Node runtime.
- **Args**: bundled `cli.js`, `--workspace`, and the workspace folder path (or `${workspaceFolder}` in generated `mcp.json`).

Set **`jmixNavigator.mcp.enabled`** to `false` to disable auto-registration. Changes apply when workspace folders or that setting change.

### Spring profiles in the extension (DESIGN §9.6)

The same `core/config` static preview and masking policy powers the **Spring Profiles** tree, the **config matrix** webview, and the MCP tool **`get_effective_config`**. All three are labelled static previews (not the runtime `Environment`). Workspace settings `jmixNavigator.launch.moduleId` / `jmixNavigator.launch.profiles` store the ordered next-run selection; they do not change on-disk `spring.profiles.active`. See [packages/vscode/README.md](../packages/vscode/README.md).

### `.cursor/mcp.json` written by the fallback command

The configure command uses `${workspaceFolder}` for the workspace path (safe to commit), but the path to the bundled `cli.js` is the **absolute** extension install location on your machine. Treat that file as machine-local or add it to `.gitignore` if your team does not share extension paths.

## Manual configuration (CLI / CI / without the extension)

Run or point MCP clients at the monorepo build:

```bash
node packages/mcp-server/dist/cli.js --workspace /path/to/jmix-project
```

Example `.cursor/mcp.json` when not using the extension (replace the `cli.js` path):

```json
{
  "mcpServers": {
    "jmix-navigator": {
      "type": "stdio",
      "command": "node",
      "args": [
        "/ABSOLUTE/PATH/TO/jmix-navigator/packages/mcp-server/dist/cli.js",
        "--workspace",
        "${workspaceFolder}"
      ]
    }
  }
}
```

## Response envelope

Every tool returns `structuredContent` plus a text content item. The envelope shape:

| Field | Meaning |
|-------|---------|
| `schemaVersion` | MCP contract version (`1.0.0`). |
| `coreSchemaVersion` | Core scan model schema from `@jmix-navigator/core`. |
| `modelRevision` | Hash of the scan snapshot used for `data`. |
| `snapshotSource` | Always `"disk"` for this server. |
| `truncated` | More list pages exist (`nextCursor` is non-null). |
| `stale` | `true` only when a rescan was attempted after the debounce window but failed, so the answer may be outdated while an older cached snapshot is served (see below). |
| `data` | Tool payload. |

Absolute workspace paths are never included in responses (any accidental embedding is redacted to repo-relative form).

## Snapshot freshness

- The workspace is scanned lazily on the first tool call and cached with its `modelRevision`.
- Within **1 second** after a successful scan, further tool calls reuse that cache with `stale: false`.
- After the debounce window, the server attempts a fresh disk rescan (concurrent tool calls share one in-flight scan). On success, `stale: false`. If the rescan fails but an earlier snapshot exists, the server returns the previous snapshot with `stale: true` and logs the error on stderr. If there is no prior snapshot, tools return `isError: true`—never an empty success.

## Tools (read-only slice)

All tools declare `readOnlyHint: true` and `openWorldHint: false`.

| Tool | Purpose |
|------|---------|
| `find_entity` | Search entities by name / FQN / module; ambiguous short names stay unresolved. |
| `get_effective_config` | Static Spring configuration preview for a module and profile selection (`mode: staticPreview`): effective properties with winner/override chain, expanded profile groups, unresolved `${…}` placeholders, `unknownSources`, and `@Profile` bean matching. Not runtime `Environment`; does not read process env or run the app. Honors `.cursorignore` and profile-aware `maskSecrets` (default on). |
| `get_entity_context` | Entity card JSON + Markdown bundle (same hygiene as `jmix-navigator context entity --json`). |
| `get_module_map` | Module coupling map aligned with `jmix-navigator map modules --json`: `builds`, `modules`, `edges`, `couplings`, `appClosures`, `conflicts`, `findings`, `externalAddons`, and optional `mermaid`. Honors `.cursorignore`. Optional `collapseStarters`, `includeMermaid` (default true), `includeEvidence` (default true). |
| `views_for_entity` | Views linked to an entity (`list` / `detail` / `read` / `lookup` / `uses`) with descriptor, route, and data-container evidence. |
| `get_view_context` | View passport JSON + Markdown (same hygiene as `jmix-navigator context view --json`). |
| `roles_for_entity` | Resource roles with entity or attribute policies on the entity (`explicit` or wildcard `*`); not effective user permissions. |
| `roles_for_view` | Roles with view policies for a screen (`explicit` or wildcard `*`), plus menu items; not effective user permissions. |
| `check_consistency` | Read-only diagnostics aligned with `jmix-navigator check --json` (rules, violations / unknown, optional scan issues). Never writes files or fixes. |
| `list_unresolved` | Unresolved references from the scan (kind, symbol, reason, candidate ids when ambiguous, source range). |
| `list_missing_translations` | Per-key missing or empty translations across locales (bundle grid semantics). |
| `neighbors` | Nodes and edges within depth 1–3 of a graph node (entity / view / role / enum / menu item). |
| `paths_between` | Shortest paths between two nodes as edge lists (`maxDepth` 1–3). |
| `list_skills` | Workspace Agent Skills catalog as metadata only (`id`, `name`, `description`, workspace-relative `path`, `source`, helper `files`, `provenance`). Optional `query` / `source` filters and list pagination. Empty list when the project has no skills. Does not return skill bodies. |
| `load_skill` | Load one skill on demand: `SKILL.md` body (YAML frontmatter stripped) or a helper file inside that skill folder via `file`. Optional `maxChars` truncation. Unknown ids and path traversal yield structured `NOT_FOUND` / `INVALID_ARGUMENT` errors. |
| `list_tasks` | Task journal entries under the workspace tasks directory (default `cursor/`): computed statuses match CLI `tasks` / `scanTasks`. Optional `dir`, `status` (one or many), `openOnly` (excludes `done` and `dropped`), and list pagination. Paths are workspace-relative POSIX only; `.cursorignore` and symlink escapes are omitted. |
| `get_task` | One task by filename or path under the tasks directory: metadata, computed status, `## Итог` (PR URLs, commit hashes, checked and open checklist items with exact 1-based lines), chain membership, and git `changedFiles` (`base..branch`) when available. Structured `NOT_FOUND` / `INVALID_ARGUMENT` / `EXCLUDED` errors for missing, disallowed paths, or ignored files. |
| `list_task_tails` | Flat paginated list of open `- [ ]` tails from task outcome sections (`file`, `title`, `branch`, `line`, `text`). Optional `dir` and list pagination. |

Skill discovery order (first slug wins): `.cursor/skills`, `.claude/skills`, `.agents/skills`, `skills`. `.cursorignore` applies; ignored skills and helper files are omitted. Paths in responses are workspace-relative POSIX.

### Pagination

`check_consistency`, `list_unresolved`, `list_missing_translations`, `get_effective_config`, `list_skills`, `list_tasks`, and `list_task_tails` accept:

| Input | Default | Max |
|-------|---------|-----|
| `limit` | 50 | 500 |
| `cursor` | — | Opaque string from prior `data.nextCursor` |

Responses include `data.total`, `data.nextCursor` (`null` on the last page), and envelope `truncated: true` when more pages remain. Cursors are bound to `modelRevision`; if the snapshot changes, pagination returns `isError` and the client should restart from page one.

Entity/view list tools (`find_entity`, `views_for_entity`, `roles_*`) use a single-page `limit` only (default 50, max 200) and set `truncated` when capped. `get_*_context` tools accept optional `maxChars` to cap Markdown.

`get_effective_config` accepts `profiles` (ordered list) or `profile` (single name), optional `module` (required when the same profile name exists in multiple Gradle modules), `keyPrefix`, and `maskSecrets` (default `true`). Properties are paginated like other list tools; beans and metadata are returned on every page.

`list_skills` accepts optional `query` (case-insensitive substring over id, name, description) and `source` (skill root such as `.cursor/skills` or `skills`). `load_skill` requires `id` and accepts optional `file` (relative path inside the skill folder) and `maxChars`.

`list_tasks` accepts optional `dir` (default `cursor`), `status` (single status or array), and `openOnly`. `get_task` requires `file` and accepts optional `dir`. `list_task_tails` accepts optional `dir`. Task tools use the same `.cursorignore` and symlink containment rules as the CLI task journal.

### Examples

```json
{
  "name": "check_consistency",
  "arguments": {
    "rules": ["missing-message-key"],
    "includeScanIssues": true,
    "limit": 20
  }
}
```

```json
{
  "name": "list_missing_translations",
  "arguments": {
    "module": "app-common",
    "locales": ["en", "ru"],
    "includeEmpty": false
  }
}
```

### `list_missing_translations` vs `missing-message-key`

- **`missing-message-key`** (via `check_consistency` / CLI `check`): a `msg://` or menu key is **used** in UI XML/menu but absent (or missing a declared locale) in project bundles.
- **`list_missing_translations`**: for keys **already present** in bundle files, reports locales where the key is missing or whitespace-only (`empty`), with fallback hints from the default bundle / other locales. It does not invent ranges in files that do not exist; entirely missing locale files are reflected as `missing` rows for keys defined in sibling locale files.

### Graph tools (`neighbors`, `paths_between`)

Nodes are scan artifacts with stable ids (`entity:…`, `view:…`, `role:…`, `enum:…`, etc.). Edges use kinds aligned with the project graph model: `extends`, `relatesTo`, `lists`, `reads`, `edits`, `uses`, `grants`, `opens`. Every returned node and edge includes **provenance**: repo-relative `source` range, `extractor` id (for example `scanner/java-entity-relation` or `linking/entity-view-relation`), and `confidence` / `resolution` when known. View→entity edges in the graph are backed by descriptor data containers and are exported with `resolution: "resolved"`.

| Input (`neighbors`) | Default | Max |
|-----------------------|---------|-----|
| `depth` | 1 | 3 |
| `nodeLimit` | 100 | 500 |
| `direction` | `both` | `in` / `out` / `both` |

| Input (`paths_between`) | Default | Max |
|---------------------------|---------|-----|
| `maxDepth` | 1 | 3 |
| `limit` | 20 | 100 |

```json
{
  "name": "neighbors",
  "arguments": {
    "target": "com.e2e.common.entity.Ticket",
    "depth": 2,
    "edgeKinds": ["lists", "grants"],
    "direction": "both"
  }
}
```

```json
{
  "name": "paths_between",
  "arguments": {
    "from": "entity:com.e2e.common.entity.Ticket",
    "to": "ticket-reader",
    "maxDepth": 3
  }
}
```

`paths_between` returns `data.paths[].edges` (empty array when no route exists within `maxDepth`). Unknown or ambiguous node symbols yield `isError: true` with a clear message — not an empty success.

List tools `views_for_entity` and `list_unresolved` also attach link/reference provenance on rows where the graph already computed a source range. Graph tools and `find_entity` honor `.cursorignore` the same way as context export: nodes whose source file is ignored are omitted with their incident edges, and entity find candidates in ignored files are not returned.

On-demand skills (`list_skills`, `load_skill`) read workspace `SKILL.md` catalogs; they are not a general file-read API. Task journal tools (`list_tasks`, `get_task`, `list_task_tails`) read markdown tasks under the workspace tasks directory only; they do not modify tasks or run bots (see [DESIGN.md](DESIGN.md) §9.8).

## Privacy

Same rules as CLI chat export and Send context:

- Paths matched by `.cursorignore` are stripped from structured context and Markdown; excluded sources are not substituted with other files. `check_consistency` drops findings in ignored files and increments `summary.excluded`.
- String fields are passed through the core secret-masking policy (`password` / `secret` / `token` / `key` patterns).
- `.gitignore` does not replace `.cursorignore` for agent export.