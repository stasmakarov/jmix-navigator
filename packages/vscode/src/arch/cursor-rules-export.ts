import {
  BP_RULE_IDS,
  buildMapData,
  type ArchitectureDiagnosticsResult,
  type ModuleMapResult,
  type ParsedArchConfig,
  type ProjectScanResult,
} from '@jmix-navigator/core';

import {
  JMIX_PROJECT_MAP_GENERATOR_ID,
} from './constants.js';
import { attachGeneratorMarker } from './rule-file-overwrite.js';

export interface BuildCursorRulesMapInput {
  scan: ProjectScanResult;
  workspaceRoot: string;
  moduleMap?: ModuleMapResult;
  archConfig?: ParsedArchConfig;
  architecture?: ArchitectureDiagnosticsResult;
}

function summarizeBp(architecture?: ArchitectureDiagnosticsResult): string {
  if (!architecture) {
    return 'Architecture checks opt-in: add `jmix-navigator.yml` to enable BP-01..BP-10 diagnostics.';
  }
  const counts = new Map<string, number>();
  for (const id of BP_RULE_IDS) {
    counts.set(id, 0);
  }
  for (const f of architecture.findings) {
    counts.set(f.ruleId, (counts.get(f.ruleId) ?? 0) + 1);
  }
  const lines = [...counts.entries()]
    .filter(([, n]) => n > 0)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([id, n]) => `- ${id}: ${n} finding(s)`);
  if (lines.length === 0) {
    return 'No active BP rule violations in the current scan.';
  }
  return ['BP summary (current scan):', ...lines].join('\n');
}

function moduleContextOverview(
  moduleMap?: ModuleMapResult,
  archConfig?: ParsedArchConfig,
): string {
  const lines: string[] = ['## Modules & contexts'];
  if (!moduleMap) {
    lines.push('- Module map: not loaded');
    return lines.join('\n');
  }
  for (const mod of [...moduleMap.modules].sort((a, b) => a.name.localeCompare(b.name))) {
    lines.push(`- Gradle \`${mod.name}\` (${mod.role}) — \`${mod.directory}\``);
  }
  const config = archConfig?.config;
  if (config) {
    lines.push('', '### Arch config contexts');
    for (const [ctxId, ctx] of Object.entries(config.contexts).sort((a, b) => a[0].localeCompare(b[0]))) {
      const mods = ctx.modules?.length ? ctx.modules.join(', ') : '(packages only)';
      lines.push(`- \`${ctxId}\`: modules [${mods}]`);
    }
  } else {
    lines.push('', '_No committed `jmix-navigator.yml` — use **Jmix: Draft architecture config** before relying on context ownership._');
  }
  return lines.join('\n');
}

export function buildCursorRulesMapBody(input: BuildCursorRulesMapInput): string {
  const mapData = buildMapData(input.scan, input.workspaceRoot);
  const basePackages = [...new Set(input.scan.entities.map((e) => e.package.split('.').slice(0, -1).join('.')))];
  const primaryBase =
    basePackages.length === 1
      ? basePackages[0]
      : basePackages.length > 1
        ? basePackages.sort((a, b) => a.localeCompare(b)).join(', ')
        : 'unknown';

  const counts = mapData.counts;
  const cliBlock = [
    '## Headless refresh',
    '- `jmix-navigator summary --json`',
    '- `jmix-navigator find <query>`',
    '- `jmix-navigator context entity <target>`',
    '- `jmix-navigator map modules --json`',
    '- MCP: `check_consistency`, `get_module_map`, `get_entity_context` (read-only)',
  ].join('\n');

  return `---
description: Jmix Navigator project map (generated metadata; alwaysApply false)
alwaysApply: false
---

# Jmix Navigator project map

> Deterministic export from the workspace scan. Live details: Jmix Navigator MCP / VS Code tree.

## Project facts

- Name: **${mapData.projectName}**
- Jmix: ${mapData.jmix.detected ? (mapData.jmix.version ?? 'detected, version unknown') : 'not detected'}
- Java: ${mapData.javaVersion?.value ?? 'unknown'}
- Base package(s) (from entities): \`${primaryBase}\`
- Counts: ${counts.entities} entities, ${counts.views} views, ${counts.roles} roles, ${counts.enums} enums, ${counts.menuItems} menu items

${moduleContextOverview(input.moduleMap, input.archConfig)}

## Architecture

${summarizeBp(input.architecture)}

${cliBlock}
`;
}

export function buildCursorRulesMapFile(input: BuildCursorRulesMapInput): string {
  return attachGeneratorMarker(buildCursorRulesMapBody(input), JMIX_PROJECT_MAP_GENERATOR_ID);
}