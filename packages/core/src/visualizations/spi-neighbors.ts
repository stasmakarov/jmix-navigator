import { readFileSync } from 'node:fs';
import path from 'node:path';

import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { beanNodeId } from '../model/ids.js';
import type { EntityFact, Provenance, ProjectScanResult } from '../model/index.js';
import { extractModuleEdges } from '../modules/extract-edges.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';

import { visualizationProvenance } from './provenance.js';
import type { EntitySliceItem } from './types.js';

function moduleForFqn(scan: ProjectScanResult, fqn: string): string | undefined {
  const entity = scan.entities.find((e) => e.fqn === fqn);
  if (entity) {
    return entity.moduleId;
  }
  const bean = scan.beans.find((b) => b.fqn === fqn);
  if (bean) {
    return bean.moduleId;
  }
  const hit = scan.enums.find((e) => e.fqn === fqn);
  return hit?.moduleId;
}

function addonRoot(pkg: string): string {
  const parts = pkg.split('.');
  if (parts.length >= 3) {
    return `${parts[0]}.${parts[1]}.${parts[2]}`;
  }
  return parts.slice(0, 2).join('.');
}

function sharesAddonScope(entity: EntityFact, fqn: string): boolean {
  const other = scanBeanOrTypePackage(fqn);
  if (!other) {
    return false;
  }
  return addonRoot(entity.package) === addonRoot(other);
}

function scanBeanOrTypePackage(fqn: string): string | undefined {
  const idx = fqn.lastIndexOf('.');
  return idx > 0 ? fqn.slice(0, idx) : undefined;
}

function readJava(workspaceRoot: string, repoRel: string): string | undefined {
  try {
    return readFileSync(path.join(workspaceRoot, repoRel), 'utf8');
  } catch {
    return undefined;
  }
}

export interface CollectSpiNeighborsOptions {
  respectCursorIgnore?: boolean;
  workspaceRoot?: string;
}

export function collectSpiNeighbors(
  scan: ProjectScanResult,
  entity: EntityFact,
  options: CollectSpiNeighborsOptions = {},
): EntitySliceItem[] {
  const root = options.workspaceRoot ?? scan.workspaceRoot;
  const respectCursorIgnore = options.respectCursorIgnore ?? true;
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(root) : undefined;
  const items: EntitySliceItem[] = [];
  const seen = new Set<string>();
  const entityModuleId = entity.moduleId;

  const pushItem = (id: string, label: string, prov: { file: string; line: number }) => {
    if (ignoreRules && isPathIgnored(prov.file, ignoreRules)) {
      return;
    }
    if (seen.has(id)) {
      return;
    }
    seen.add(id);
    items.push({
      id,
      label,
      kind: id.startsWith('bean:') ? 'bean' : 'type',
      provenance: visualizationProvenance({ file: prov.file, line: prov.line, confidence: 'explicit' }),
    });
  };

  const moduleEdges = extractModuleEdges({
    workspaceRoot: root,
    gradleModules: scan.modules,
    scan,
    respectCursorIgnore,
  });
  for (const edge of moduleEdges) {
    if (edge.kind !== 'implements' && edge.kind !== 'listensTo') {
      continue;
    }
    const touchesEntityModule = edge.from === entityModuleId || edge.to === entityModuleId;
    if (!touchesEntityModule) {
      continue;
    }
    for (const ev of edge.evidence) {
      const id = `spi:${edge.kind}:${ev.file}:${ev.line}`;
      pushItem(id, ev.detail ?? edge.kind, { file: ev.file, line: ev.line });
    }
  }

  for (const bean of scan.beans) {
    const source = readJava(root, bean.provenance.file);
    if (!source) {
      continue;
    }
    const parsed = parseJavaSource(source, bean.provenance.file);
    if (!parsed.ok) {
      continue;
    }
    const ctx = buildCompilationUnitContext(parsed.cst);
    const implementsMatch = source.match(/\bimplements\s+([^{]+)\{/);
    if (implementsMatch) {
      const ifaceList = implementsMatch[1]!
        .split(',')
        .map((s) => s.trim().split('<')[0]!.trim())
        .filter(Boolean);
      for (const ifaceRaw of ifaceList) {
        const ifaceFqn = ifaceRaw.includes('.')
          ? ifaceRaw
          : resolveJavaTypeName(ifaceRaw, ctx);
        if (!ifaceFqn) {
          continue;
        }
        const ifaceModule = moduleForFqn(scan, ifaceFqn);
        if (!ifaceModule || ifaceModule === bean.moduleId) {
          continue;
        }
        const touchesEntity =
          bean.referencedEntityIds.includes(entity.id) ||
          ifaceModule === entityModuleId ||
          sharesAddonScope(entity, ifaceFqn);
        if (!touchesEntity) {
          continue;
        }
        pushItem(bean.id, bean.fqn, {
          file: bean.provenance.file,
          line: bean.provenance.line,
        });
        const ifaceId = `type:${ifaceFqn}`;
        pushItem(ifaceId, ifaceFqn, {
          file: bean.provenance.file,
          line: bean.provenance.line,
        });
      }
    }

    if (!source.includes('@EventListener') && !source.includes('@TransactionalEventListener')) {
      continue;
    }
    const re =
      /@(?:Transactional)?EventListener(?:\([^)]*\))?\s*(?:public\s+)?[\w<>.,\s]+\s+\w+\s*\(\s*([^)]+)\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) {
      const param = m[1]!.trim().split(/\s+/)[0] ?? '';
      const eventFqn = param.includes('.')
        ? param.split('<')[0]!.trim()
        : resolveJavaTypeName(param.split('<')[0]!.trim(), ctx);
      if (!eventFqn) {
        continue;
      }
      const eventMod = moduleForFqn(scan, eventFqn) ?? findModuleByPackage(scan, eventFqn);
      if (!eventMod || eventMod === bean.moduleId) {
        continue;
      }
      if (eventMod !== entityModuleId && !sharesAddonScope(entity, eventFqn)) {
        continue;
      }
      pushItem(bean.id, bean.fqn, {
        file: bean.provenance.file,
        line: bean.provenance.line,
      });
    }
  }

  items.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
  return items;
}

function findModuleByPackage(scan: ProjectScanResult, fqn: string): string | undefined {
  const pkg = scanBeanOrTypePackage(fqn);
  if (!pkg) {
    return undefined;
  }
  const entityHit = scan.entities.find((e) => e.package === pkg || e.fqn.startsWith(`${pkg}.`));
  return entityHit?.moduleId;
}

export function beanSliceItem(bean: { id: string; fqn: string; provenance: Provenance }): EntitySliceItem {
  return {
    id: bean.id,
    label: bean.fqn,
    kind: 'bean',
    provenance: visualizationProvenance(bean.provenance),
  };
}

export function syntheticBeanId(fqn: string): string {
  return beanNodeId(fqn);
}