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

## Cursor configuration

Add to `.cursor/mcp.json` (use an absolute path to `cli.js` on your machine):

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
| `get_entity_context` | Entity card JSON + Markdown bundle (same hygiene as `jmix-navigator context entity --json`). |
| `views_for_entity` | Views linked to an entity (`list` / `detail` / `read` / `lookup` / `uses`) with descriptor, route, and data-container evidence. |
| `get_view_context` | View passport JSON + Markdown (same hygiene as `jmix-navigator context view --json`). |
| `roles_for_entity` | Resource roles with entity or attribute policies on the entity (`explicit` or wildcard `*`); not effective user permissions. |
| `roles_for_view` | Roles with view policies for a screen (`explicit` or wildcard `*`), plus menu items; not effective user permissions. |
| `check_consistency` | Read-only diagnostics aligned with `jmix-navigator check --json` (rules, violations / unknown, optional scan issues). Never writes files or fixes. |
| `list_unresolved` | Unresolved references from the scan (kind, symbol, reason, candidate ids when ambiguous, source range). |
| `list_missing_translations` | Per-key missing or empty translations across locales (bundle grid semantics). |

### Pagination

`check_consistency`, `list_unresolved`, and `list_missing_translations` accept:

| Input | Default | Max |
|-------|---------|-----|
| `limit` | 50 | 500 |
| `cursor` | — | Opaque string from prior `data.nextCursor` |

Responses include `data.total`, `data.nextCursor` (`null` on the last page), and envelope `truncated: true` when more pages remain. Cursors are bound to `modelRevision`; if the snapshot changes, pagination returns `isError` and the client should restart from page one.

Entity/view list tools (`find_entity`, `views_for_entity`, `roles_*`) use a single-page `limit` only (default 50, max 200) and set `truncated` when capped. `get_*_context` tools accept optional `maxChars` to cap Markdown.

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

Later phases will add graph tools and effective config preview (see [DESIGN.md](DESIGN.md) §9.2).

## Privacy

Same rules as CLI chat export and Send context:

- Paths matched by `.cursorignore` are stripped from structured context and Markdown; excluded sources are not substituted with other files. `check_consistency` drops findings in ignored files and increments `summary.excluded`.
- String fields are passed through the core secret-masking policy (`password` / `secret` / `token` / `key` patterns).
- `.gitignore` does not replace `.cursorignore` for agent export.