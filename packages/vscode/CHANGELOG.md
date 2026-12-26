# Change Log

All notable changes to the **Jmix Navigator** VS Code extension are documented here.

## [Unreleased]

### Docs

- Trademark disclaimer in extension `description` and README for Open VSX / Marketplace listings

### TableLens metrics webview

- **TableLens metrics** panel uses vendored **@digitilius/tablelens** (Apache-2.0) for focus+context browsing of entity/view/role/module metrics, with live rescan updates, VS Code theme integration, and source navigation

### Messages editor

- **Jmix Navigator: Edit Messages** — table of one logical message bundle across locales, with filter, “only missing”, add, and confirmed delete
- Lossless `.properties` edits through `WorkspaceEdit` (comments, order, separators, continuations, escapes, CRLF/LF, unsaved buffers, native undo). In-table Undo runs the editor undo for the last table edit
- Same-cell conflicts reload instead of overwriting; `.cursorignore` columns stay visible and read-only

## [0.1.0] — 2026-12-18

Initial public 0.x release.

### Extension UI

- **Project tree** — Jmix-aware navigation (entities, views, roles, Liquibase, messages, menus) with Project Properties; **By Type** and **By Feature** layouts
- **Entity Card** webview with attributes, relationships, and gaps
- **Diagnostics** — consistency findings in the tree and entity card (read-only)
- **Entity context** — copy or preview Markdown/JSON exports with provenance, `.cursorignore` filtering, and configurable secret masking
- Incremental rescans via file watcher and save debounce

### CLI and agents

- Headless **`@jmix-navigator/cli`** in the monorepo (`summary`, `find`, `context`, `check`, `map`, `scan`); see [docs/CLI.md](../../docs/CLI.md)
- **Bundled MCP server** — 12 read-only tools (`find_entity`, `get_entity_context`, `get_view_context`, `views_for_entity`, `roles_for_entity`, `roles_for_view`, `check_consistency`, `list_unresolved`, `list_missing_translations`, `neighbors`, `paths_between`, `get_effective_config`) with **auto-registration** in VS Code / Cursor when the setting is enabled
- VSIX ships `dist/mcp-server/cli.js` for zero-config agent tooling

### Spring configuration

- Spring **profile** tree nodes, config matrix webview, profile picker for the next run, `bootRun` helper, and launch-configuration merge — static effective-config preview (not runtime Environment)

### Packaging

- `npm run package` at the repo root produces a verified `.vsix` (includes `LICENSE`, `CHANGELOG.md`, and bundled MCP server)