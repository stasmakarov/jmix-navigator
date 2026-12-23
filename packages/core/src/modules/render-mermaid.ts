import type { ModuleCoupling, ModuleMapModule, RenderModuleMapMermaidOptions } from './types.js';
import type { BuildMapEntry } from './types.js';

function sanitizeMermaidId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, '_');
}

function nodeLabel(mod: ModuleMapModule): string {
  const size = `e${mod.sizes.entities} v${mod.sizes.views} s${mod.sizes.services} lb${mod.sizes.liquibase}`;
  return `${mod.name}<br/>${mod.role}<br/>${size}`;
}

function formatEdgeLabel(coupling: ModuleCoupling): string {
  const parts: string[] = [];
  const kinds = Object.keys(coupling.countsByKind).sort() as (keyof typeof coupling.countsByKind)[];
  for (const kind of kinds) {
    const count = coupling.countsByKind[kind];
    if (count) {
      parts.push(`${kind}:${count}`);
    }
  }
  const total = coupling.totalCount;
  return parts.length > 0 ? `${parts.join(',')} (${total})` : String(total);
}

export interface RenderModuleMapMermaidInput {
  builds: BuildMapEntry[];
  modules: ModuleMapModule[];
  couplings: ModuleCoupling[];
}

export function renderModuleMapMermaid(
  map: RenderModuleMapMermaidInput,
  options: RenderModuleMapMermaidOptions = {},
): string {
  const lines: string[] = ['flowchart BT'];

  const visibleModules = options.collapseStarters
    ? map.modules.filter((m) => m.role !== 'starter')
    : [...map.modules];

  const visibleIds = new Set(visibleModules.map((m) => m.id));

  const modulesByBuild = new Map<string, ModuleMapModule[]>();
  for (const mod of visibleModules) {
    const list = modulesByBuild.get(mod.buildId) ?? [];
    list.push(mod);
    modulesByBuild.set(mod.buildId, list);
  }

  const buildsSorted = [...map.builds].sort((a, b) => a.id.localeCompare(b.id));
  for (const build of buildsSorted) {
    const mods = (modulesByBuild.get(build.id) ?? []).sort((a, b) => a.id.localeCompare(b.id));
    if (mods.length === 0) {
      continue;
    }
    const subgraphId = sanitizeMermaidId(build.id);
    const title = build.dir === '.' ? 'root' : build.dir;
    lines.push(`  subgraph ${subgraphId}["${title}"]`);
    for (const mod of mods) {
      const nid = sanitizeMermaidId(mod.id);
      lines.push(`    ${nid}["${nodeLabel(mod)}"]`);
    }
    lines.push('  end');
  }

  const couplingsSorted = [...map.couplings].sort(
    (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );

  for (const coupling of couplingsSorted) {
    if (!visibleIds.has(coupling.from) || !visibleIds.has(coupling.to)) {
      if (options.collapseStarters) {
        continue;
      }
    }
    if (!visibleIds.has(coupling.from) || !visibleIds.has(coupling.to)) {
      continue;
    }
    const from = sanitizeMermaidId(coupling.from);
    const to = sanitizeMermaidId(coupling.to);
    const label = formatEdgeLabel(coupling).replace(/"/g, "'");
    lines.push(`  ${from} -->|"${label}"| ${to}`);
  }

  return `${lines.join('\n')}\n`;
}