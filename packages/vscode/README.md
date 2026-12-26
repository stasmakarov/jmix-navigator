# Jmix Navigator

VS Code / Cursor extension for **Jmix 3.x** projects: a project tree and fact index without code generation—useful for humans and for AI context in the editor.

> Independent community tool, not affiliated with, endorsed by, or sponsored by Haulmont or Jmix. Jmix is a trademark of Haulmont.

## Features

- **Project tree** with seven domain groups (entities, views, enums, roles, Liquibase, messages, menu) plus **Project Properties** at the root
- **By Type / By Feature** tree layouts (toggle from the Jmix view title bar)
- **Incremental updates** via filesystem watcher and debounced rescan on save
- **Diagnostics** for selected consistency checks (MVP)
- **Entity Card** read-only webview: attributes, relations, views, roles, messages, Liquibase, and gap hints
- **Preview / Copy entity context** with provenance references for chat and agents
- **Automatic MCP registration** for the bundled read-only `jmix-navigator` stdio server (VS Code MCP provider and Cursor extension API when available); disable with `jmixNavigator.mcp.enabled`
- **Spring Profiles** (DESIGN §9.6): profiles tree (per module), static **config matrix** webview, **next-run profile picker** (status bar + workspace settings), optional `bootRun` / `launch.json` helpers (nothing runs automatically)
- **`.cursorignore` respect** and **secret masking** in exported context and config preview (configurable hygiene)
- **Messages table** — edit one logical bundle across locales (filter, missing translations, add/delete) through `WorkspaceEdit`

Gradle is not executed; facts come from static scanning of sources and resources.

## Requirements

- VS Code **1.85+** or a compatible **Cursor** build
- A workspace folder containing a Jmix Gradle project (`build.gradle` / `build.gradle.kts`)

## Install from VSIX

Build or download `jmix-navigator-<version>.vsix`, then:

### VS Code

1. Command Palette → **Extensions: Install from VSIX...** and pick the file, or
2. Terminal: `code --install-extension path/to/jmix-navigator-<version>.vsix`

### Cursor

1. Command Palette → **Extensions: Install from VSIX...** and pick the file, or
2. Terminal: `cursor --install-extension path/to/jmix-navigator-<version>.vsix`

Reload the window if prompted. Open a Jmix project folder; the **Jmix** activity bar icon opens the navigator tree.

## MCP for agents

The VSIX includes a bundled copy of `@jmix-navigator/mcp-server`. For Jmix workspace folders, the extension registers that stdio server so Copilot / Cursor agents can call read-only tools (`find_entity`, `get_entity_context`, `check_consistency`, and others) with zero manual setup. See [docs/MCP.md](../../docs/MCP.md) for tool details.

| Setting / command | Purpose |
|-------------------|---------|
| `jmixNavigator.mcp.enabled` (default `true`) | Turn automatic MCP registration off |
| **Jmix Navigator: Configure MCP for Cursor** | Writes or merges `.cursor/mcp.json` when Cursor’s `vscode.cursor.mcp.registerServer` API is unavailable |
| **Jmix Navigator: Select Profiles for Next Run** | Ordered multi-select; stored in `jmixNavigator.launch.*` workspace settings |
| **Jmix Navigator: Open Spring Config Matrix** | Static preview grid (`key × base × profiles × effective`), not runtime `Environment` |
| **Jmix Navigator: Run bootRun with Selected Profiles** | Confirms then runs Gradle in a terminal (trusted workspace) |
| **Jmix Navigator: Add Spring Launch Configuration** | Merge-only update to `.vscode/launch.json` (Jmix-owned entries only) |
| `jmixNavigator.maskSecrets` / `jmixNavigator.sensitiveProfiles` | Matrix masking policy (default: mask secret-like keys in `prod` / `staging` profile files) |
| **Jmix Navigator: Edit Messages** | Table of one logical message bundle (key × locale). Context menu on the Message Bundle group or a bundle node, and the Command Palette |

## Messages table

**Jmix Navigator: Edit Messages** opens a webview for one logical bundle (`messages.properties` plus `messages_<locale>.properties` in the same package). Rows are keys in file order; columns are the locales of that bundle, plus locales declared in `jmix.core.available-locales` when that property is set. A locale file that exists but was not declared is kept and marked “not in available-locales”. `messages.properties` is the `default` column, not `en`.

- Filter matches keys and values. **Only missing** keeps keys that are absent, empty, or whitespace-only in any existing locale file.
- Missing, empty, and whitespace-only cells are highlighted separately. A fallback from another locale is a tooltip, not the cell’s own value.
- Edits apply to the open text documents with `WorkspaceEdit`, so unsaved buffers, dirty state, and the editor Undo/Redo stack are the ones VS Code already uses. **Undo** in the table runs that editor undo for the last change from the table. **Save** writes the bundle’s dirty documents and refreshes the project model and diagnostics.
- **Add key** inserts the key next to sibling keys that share the prefix up to the last `.` or `/`, or at the end of the file. Empty cells are stored as empty translations. A missing locale file is created only if its checkbox is checked.
- **Delete** asks for confirmation and removes the key from every locale file in the bundle. Comments and blank lines next to the entry stay.
- If a file changed after the table was loaded, an edit to that same cell is not applied; the table reloads and shows the current value. Edits to other rows are rebased when this cell’s value is still the one you started from.
- A file matched by `.cursorignore` stays visible and is read-only, with the reason in the column header. The webview receives basenames and cell text, not absolute paths.
- Renaming keys is not part of this editor.

Node is resolved as `node` on `PATH` unless the extension host’s `process.execPath` is already a Node binary (see MCP.md).

## Development

From the monorepo root:

```bash
npm install
npm run build -w jmix-navigator
```

## License

Apache-2.0 — see [LICENSE](LICENSE) and the [repository](https://github.com/stasmakarov/jmix-navigator).