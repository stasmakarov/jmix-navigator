# Jmix Navigator

VS Code / Cursor extension for **Jmix 3.x** projects: a project tree and fact index without code generation—useful for humans and for AI context in the editor.

## Features

- **Project tree** with seven domain groups (entities, views, enums, roles, Liquibase, messages, menu) plus **Project Properties** at the root
- **By Type / By Feature** tree layouts (toggle from the Jmix view title bar)
- **Incremental updates** via filesystem watcher and debounced rescan on save
- **Diagnostics** for selected consistency checks (MVP)
- **Entity Card** read-only webview: attributes, relations, views, roles, messages, Liquibase, and gap hints
- **Preview / Copy entity context** with provenance references for chat and agents
- **Automatic MCP registration** for the bundled read-only `jmix-navigator` stdio server (VS Code MCP provider and Cursor extension API when available); disable with `jmixNavigator.mcp.enabled`
- **`.cursorignore` respect** and **secret masking** in exported context (configurable hygiene)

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

Node is resolved as `node` on `PATH` unless the extension host’s `process.execPath` is already a Node binary (see MCP.md).

## Development

From the monorepo root:

```bash
npm install
npm run build -w jmix-navigator
```

## License

Apache-2.0 — see [LICENSE](LICENSE) and the [repository](https://github.com/stasmakarov/jmix-navigator).