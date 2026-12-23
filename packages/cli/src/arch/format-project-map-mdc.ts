import {
  ARCH_CONFIG_FILE_NAME,
  BP_RULE_IDS,
  type ArchitectureDiagnosticsResult,
  type ArchConfig,
  type ModuleMapModule,
  type ModuleMapResult,
  type ProjectScanResult,
} from '@jmix-navigator/core';

function sortedModuleRows(
  modules: ModuleMapModule[],
  archModules?: Record<string, { layer: string; root: string }>,
): string[] {
  const rows = modules.map((m) => {
    const arch =
      archModules &&
      Object.entries(archModules).find(([, e]) => e.root.replace(/^\.\//, '') === m.directory.replace(/^\.\//, ''));
    const layer = arch ? `${arch[0]} (${arch[1].layer})` : m.role ?? 'unknown';
    return `- **${m.name}** — \`${m.directory}\` — ${layer}`;
  });
  return rows.sort((a, b) => a.localeCompare(b));
}

function contextLines(config?: ArchConfig): string[] {
  if (!config?.contexts) {
    return ['- _(no contexts configured)_'];
  }
  const lines = Object.entries(config.contexts).map(([id, ctx]) => {
    const mods = ctx.modules?.length ? ctx.modules.join(', ') : '—';
    const pkgs = ctx.packages?.length ? ctx.packages.join(', ') : '—';
    return `- **${id}**: modules [${mods}]; packages [${pkgs}]`;
  });
  return lines.sort((a, b) => a.localeCompare(b));
}

function bpSummary(architecture: ArchitectureDiagnosticsResult): string[] {
  const byRule = new Map<string, number>();
  for (const id of BP_RULE_IDS) {
    byRule.set(id, 0);
  }
  for (const f of architecture.findings) {
    byRule.set(f.ruleId, (byRule.get(f.ruleId) ?? 0) + 1);
  }
  const lines: string[] = [];
  for (const id of BP_RULE_IDS) {
    const count = byRule.get(id) ?? 0;
    if (count > 0) {
      lines.push(`- **${id}**: ${count} active finding(s)`);
    }
  }
  if (lines.length === 0) {
    lines.push('- No active BP findings (opt-in rules may be disabled without jmix-navigator.yml).');
  }
  return lines;
}

export function formatProjectMapMdc(input: {
  scan: ProjectScanResult;
  moduleMap: ModuleMapResult;
  archConfig?: ArchConfig;
  architecture: ArchitectureDiagnosticsResult;
}): string {
  const projectName =
    input.scan.projectProperties?.projectName.value ??
    input.moduleMap.builds[0]?.id ??
    'workspace';
  const jmixVersion = input.scan.jmix.jmixVersion ?? 'unknown';
  const counts = {
    entities: input.scan.entities.length,
    views: input.scan.views.length,
    services: input.scan.beans.length,
    modules: input.moduleMap.modules.length,
    contexts: input.archConfig ? Object.keys(input.archConfig.contexts).length : 0,
  };

  const body = [
    '---',
    'description: Jmix Navigator project map (modules, contexts, BP rules, CLI/MCP entry points)',
    'alwaysApply: false',
    '---',
    '',
    `# ${projectName} — Jmix Navigator map`,
    '',
    `Jmix **${jmixVersion}** · ${counts.modules} Gradle module(s) · ${counts.entities} entities · ${counts.views} views · ${counts.services} Spring beans`,
    '',
    '## Modules & layers',
    ...sortedModuleRows(input.moduleMap.modules, input.archConfig?.modules),
    '',
    '## Business contexts',
    ...contextLines(input.archConfig),
    '',
    '## Active architecture rules (BP-01…BP-10)',
    ...bpSummary(input.architecture),
    '',
    '## Navigator commands (read-only)',
    '',
    'CLI (`jmix-navigator` / `jmix-nav`):',
    '- `arch check --json` — BP diagnostics + role/menu checks',
    '- `arch init` / `arch export-rules` — draft `jmix-navigator.yml` and `.cursor/rules` map',
    '- `arch restructuring-plan --md` — phased refactor plan with file:line evidence',
    '- `services [bean]` — dependency and consumer index',
    '- `map modules --json` / `check --json` — module coupling and consistency diagnostics',
    '',
    'MCP tools:',
    '- `get_architecture_diagnostics` — same BP + role/menu bundle as `arch check`',
    '- `get_service_context` — bean dependencies and known consumers',
    '- `get_module_map` · `check_consistency` · `get_entity_context` / `get_view_context`',
    '',
    `Canonical architecture config: \`${ARCH_CONFIG_FILE_NAME}\` (not modified by export).`,
    'Prefer MCP/CLI for live facts; this file is a stable orientation snapshot.',
    '',
  ].join('\n');

  return body;
}