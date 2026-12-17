# Jmix Navigator

VS Code / Cursor extension for **Jmix 3.x** projects: a project tree and fact index without code generation—useful for humans and for AI context in the editor.

## Features

- **Project tree** with seven domain groups (entities, views, enums, roles, Liquibase, messages, menu) plus **Project Properties** at the root
- **By Type / By Feature** tree layouts (toggle from the Jmix view title bar)
- **Incremental updates** via filesystem watcher and debounced rescan on save
- **Diagnostics** for selected consistency checks (MVP)
- **Entity Card** read-only webview: attributes, relations, views, roles, messages, Liquibase, and gap hints
- **Preview / Copy entity context** with provenance references for chat and agents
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

## Development

From the monorepo root:

```bash
npm install
npm run build -w jmix-navigator
```

## License

Apache-2.0 — see [LICENSE](LICENSE) and the [repository](https://github.com/stasmakarov/jmix-navigator).