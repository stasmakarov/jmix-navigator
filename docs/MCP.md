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
| `truncated` | Result lists or Markdown were capped by limits. |
| `stale` | `true` if served from an in-process cache inside the debounce window (see below). |
| `data` | Tool payload. |

Absolute workspace paths are never included in responses.

## Snapshot freshness

- The workspace is scanned lazily on the first tool call and cached with its `modelRevision`.
- Before each tool call, if at least **1 second** has passed since the last scan, the server rescans from disk; otherwise it reuses the cache and sets `stale: true`.
- Scan failures return an MCP tool error (`isError: true`) with a clear message—never an empty success.

## Tools (current slice)

All tools declare `readOnlyHint: true` and `openWorldHint: false`.

| Tool | Purpose |
|------|---------|
| `find_entity` | Search entities by name / FQN / module; ambiguous short names stay unresolved. |
| `get_entity_context` | Entity card JSON + Markdown bundle (same hygiene as `jmix-navigator context entity --json`). |

Later phases will add views, roles, consistency checks, graph tools, and skills catalog (see [DESIGN.md](DESIGN.md) §9.2).

## Privacy

Same rules as CLI chat export and Send context:

- Paths matched by `.cursorignore` are stripped from structured context and Markdown; excluded sources are not substituted with other files.
- String fields are passed through the core secret-masking policy (`password` / `secret` / `token` / `key` patterns).
- `.gitignore` does not replace `.cursorignore` for agent export.