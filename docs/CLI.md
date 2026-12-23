# Headless CLI (`jmix-navigator`)

Read-only command-line interface for external bots and cloud agents. It shares the same scanner, queries, context export, diagnostics, and map builders as the VS Code extension (`@jmix-navigator/core`).

## Installation and invocation

From a built monorepo:

```bash
npm run build
node packages/cli/dist/cli.js --help
npm run scan -- /path/to/jmix-project
```

With the workspace package linked or published:

```bash
npx jmix-navigator --root /path/to/project summary
```

The binary name is **`jmix-navigator`**. The workspace root defaults to the current working directory unless `--root` is set.

## Global options

| Option | Description |
|--------|-------------|
| `--root <path>` | Jmix workspace root (directory). Default: `process.cwd()`. Not used by `scan` (see below). |
| `--json` | Emit a **versioned CLI JSON envelope** on stdout (see [JSON envelope](#json-envelope)). |
| `--md` | Emit a Markdown report on stdout (where the command supports it). |
| `--max-chars <n>` | Cap plain-text and Markdown body; a truncation note is appended when the cap is hit. |
| `-h`, `--help` | Show usage on stderr and exit `0`. |

`--json` and `--md` are mutually exclusive.

### Default output formats

| Command | Default when neither `--json` nor `--md` |
|---------|----------------------------------------|
| `summary` | Plain text |
| `find` | Plain text |
| `context entity` / `context view` | **Markdown** |
| `check` | Plain text |
| `map` | **Markdown** |
| `tasks` / `tasks show` | **Markdown** |
| `scan` | Plain text summary (not the CLI envelope; see `scan`) |

## JSON envelope

Commands that support `--json` wrap their payload in a stable envelope (separate from the core `ProjectScanResult.schemaVersion`):

| Field | Meaning |
|-------|---------|
| `schemaVersion` | CLI envelope version (`1.0.0`). |
| `coreSchemaVersion` | Core scan model schema version. |
| `command` | Subcommand name (`summary`, `find`, `context`, `check`, `map`, …). |
| `modelRevision` | Hash of the scan snapshot used to produce `data`. |
| `snapshotSource` | Always `"disk"`. |
| `workspaceRoot` | Resolved workspace path, or `null` on scan failure. |
| `truncated` | Whether `--max-chars` shortened text/md output. |
| `ok` | Command success flag (e.g. `check` is `false` when violations exist). |
| `error` | `{ code, message }` or `null`. |
| `data` | Command-specific payload or `null`. |

The debug **`scan`** subcommand does **not** use this envelope. With `scan --json` you get the raw **`ProjectScanResult`** JSON from core instead.

## Exit codes

| Code | Meaning |
|------|---------|
| `0` | Success. For **`check`**: no **violations** (diagnostics with `status: "violation"`). Unknown diagnostics, scan gaps, unresolved references, and conflicts alone do **not** cause exit `1`. |
| `1` | Command-specific failure: **`check`** found at least one violation; **`context`** or **`tasks show`** target not found; **`scan`** missing/invalid `<path>`. |
| `2` | Usage error or ambiguous context (bad flags, unknown `--rule`, bad `map modules` flags, missing query, etc.). |
| `3` | Cannot scan: workspace root missing or not a directory, or `scanProject` threw. |

## Commands

### `summary`

Scan the workspace and print a concise project summary (modules, Jmix version, entity/view counts, diagnostic counts, scan issues).

```bash
jmix-navigator --root . summary
jmix-navigator --root . --json summary
jmix-navigator --root . --md summary
```

No positional arguments.

### `find <query>`

Search entities, views, roles, enums, menus, and messages.

```bash
jmix-navigator find Customer --kind entity --limit 20
jmix-navigator --root . --json find Ticket --module app-admin
```

Options after the query:

| Option | Values / default |
|--------|------------------|
| `--kind` | `entity` \| `view` \| `role` \| `enum` \| `menu` \| `message` \| `all` (default) |
| `--module` | Gradle module name |
| `--limit` | Max matches (default `50`) |
| `--exact` | Case-sensitive whole-field match |

### `context entity <target>` / `context view <target>`

Export entity or view context (same hygiene and filters as the extension). **Markdown by default.**

```bash
jmix-navigator context entity Ticket
jmix-navigator context view Ticket.list
jmix-navigator --json context entity com.e2e.admin.entity.Ticket
```

Exit `1` if the target is not found; exit `2` if the target is ambiguous.

### `check`

Run consistency diagnostics on the workspace scan.

```bash
jmix-navigator check
jmix-navigator check --rule missing-message-key --rule column-not-in-liquibase
jmix-navigator check --include-scan-issues
```

| Option | Description |
|--------|-------------|
| `--rule <id>` | Repeatable. `missing-message-key` \| `column-not-in-liquibase`. |
| `--include-scan-issues` | In text/Markdown, also list gaps, unresolved references, and conflicts. |

Exit `0` when there are only unknown diagnostics and/or scan issues without violations. Exit `1` when at least one **violation** is present.

### `map`

Compact read-only project map. **Markdown by default.**

```bash
jmix-navigator map
jmix-navigator --json map
```

### `map modules`

Gradle module coupling map: typed edges with evidence, per-app closures, ambiguous symbol conflicts, and boundary findings (`core-imports-flowui`, `mismatched-bom-version`, `mismatched-jmix-plugin-version`). **Markdown by default** (Mermaid diagram plus summary tables).

```bash
jmix-navigator map modules
jmix-navigator map modules --collapse-starters
jmix-navigator --json map modules
```

| Option | Description |
|--------|-------------|
| `--collapse-starters` | Omit `starter`-role modules as standalone Mermaid nodes (edges still reflected in couplings). |

`--json` returns the `analyzeModuleMap` payload plus a deterministic `mermaid` string inside the standard CLI envelope (`schemaVersion: 1.0.0`). Paths in `data` are workspace-relative POSIX only. Gradle is not executed.

### `tasks`

Task journal (§9.8): statuses from git + frontmatter, parent chains, and open checklist tails in `## Итог`. **Markdown by default.**

```bash
jmix-navigator tasks
jmix-navigator --root . tasks --open --tails
jmix-navigator --json tasks --dir cursor
```

| Option | Description |
|--------|-------------|
| `--dir <path>` | Tasks directory relative to workspace root (default: `cursor`). |
| `--open` | Exclude `done` and `dropped` tasks (keeps in-progress, review, tails variants, hold, unknown, etc.). |
| `--tails` | Only tasks that still have open `- [ ]` tails (and matching tail list). |

No positional arguments besides subcommands.

### `tasks show <file>`

Single task card: status, metadata, `## Итог`, open tails, chain rollup, and changed files from `base..branch` when git can resolve them.

```bash
jmix-navigator tasks show groups-task.md
jmix-navigator --root . --json tasks show cursor/groups-fix-task.md
```

| Option | Description |
|--------|-------------|
| `--dir <path>` | Tasks directory relative to workspace root (default: `cursor`). |

Exit `1` when the task file is not found (after ignore/symlink rules).

### `scan <path>` (debug)

Full scanner dump for debugging and tests. Does **not** use `--root` or the CLI JSON envelope.

```bash
jmix-navigator scan ./my-jmix-app
jmix-navigator scan ./my-jmix-app --json
npm run scan -- ./my-jmix-app
```

| Option | Description |
|--------|-------------|
| `--json` | Pretty-printed **`ProjectScanResult`** on stdout (core schema). |
| (default) | Human-readable scan summary text. |

`<path>` is resolved relative to the current working directory. Exit `1` for a missing argument or invalid path.

## Privacy

Same rules as the extension and MCP: paths blocked by `.cursorignore` are not read; sensitive profile values are masked in exported context and map output.

## Related design

See [DESIGN.md §9.8–§9.9](DESIGN.md) for the task journal and bot workflow. Future commands (`arch`, `mcp`) are described there but are not implemented yet.