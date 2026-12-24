import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { EntityFact, ProjectScanResult } from '../model/index.js';
import { entityNodeId } from '../model/ids.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';

export interface ReplaceEntityLink {
  id: string;
  label: string;
  relation: 'replaces' | 'replacedBy';
  moduleId: string;
  provenance: { file: string; line: number };
}

function resolveEntityRef(
  scan: ProjectScanResult,
  refText: string,
  ctx: ReturnType<typeof buildCompilationUnitContext>,
): EntityFact | undefined {
  const raw = refText.replace(/\.class\s*$/, '').trim();
  const fqn = raw.includes('.') ? raw : resolveJavaTypeName(raw, ctx);
  if (!fqn) {
    return undefined;
  }
  return scan.entities.find((e) => e.fqn === fqn);
}

export function findReplaceEntityLinks(
  scan: ProjectScanResult,
  entity: EntityFact,
  workspaceRoot?: string,
): ReplaceEntityLink[] {
  const links: ReplaceEntityLink[] = [];
  const seen = new Set<string>();

  const root = workspaceRoot ?? scan.workspaceRoot;
  for (const candidate of scan.entities) {
    const file = path.join(root, candidate.javaFile);
    let source: string;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const parsed = parseJavaSource(source, candidate.javaFile);
    if (!parsed.ok) {
      continue;
    }
    const ctx = buildCompilationUnitContext(parsed.cst);
    const re = /@ReplaceEntity(?:\s*\(\s*(?:value\s*=\s*)?([^)]+?)\s*\))?/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(source)) !== null) {
      const arg = match[1]?.trim() ?? '';
      const target = resolveEntityRef(scan, arg || 'Object', ctx);
      if (!target) {
        continue;
      }
      const line = source.slice(0, match.index).split('\n').length;
      const prov = { file: candidate.javaFile, line };
      if (target.id === entity.id && candidate.id !== entity.id) {
        const key = `replacedBy:${candidate.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          links.push({
            id: candidate.id,
            label: candidate.fqn,
            relation: 'replacedBy',
            moduleId: candidate.moduleId,
            provenance: prov,
          });
        }
      }
      if (candidate.id === entity.id && target.id !== entity.id) {
        const key = `replaces:${target.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          links.push({
            id: target.id,
            label: target.fqn,
            relation: 'replaces',
            moduleId: target.moduleId,
            provenance: prov,
          });
        }
      }
    }
  }

  links.sort(
    (a, b) =>
      a.relation.localeCompare(b.relation) || a.label.localeCompare(b.label) || a.id.localeCompare(b.id),
  );
  return links;
}

export function replaceEntityPartnerIds(
  scan: ProjectScanResult,
  entity: EntityFact,
  workspaceRoot?: string,
): Set<string> {
  const ids = new Set<string>([entity.id]);
  for (const link of findReplaceEntityLinks(scan, entity, workspaceRoot)) {
    ids.add(link.id);
  }
  return ids;
}

export function entityLabelFromId(scan: ProjectScanResult, id: string): string {
  if (id.startsWith('entity:')) {
    return scan.entities.find((e) => e.id === id)?.fqn ?? id;
  }
  return id;
}

export function entityIdForFqn(scan: ProjectScanResult, fqn: string): string | undefined {
  const hit = scan.entities.find((e) => e.fqn === fqn);
  return hit?.id ?? entityNodeId(fqn);
}