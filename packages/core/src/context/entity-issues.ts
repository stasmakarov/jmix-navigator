import type { EntityFact, ProjectScanResult, ScanConflict, ScanGap, UnresolvedReference } from '../model/index.js';

import type { FeatureBindings } from '../linking/feature-linking.js';
import type { ProjectIndexes } from '../indexes/project-indexes.js';

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/');
}

/** Repo-relative paths tied to an entity slice (for gap/unresolved filtering). */
export function collectEntityRelatedPaths(
  result: ProjectScanResult,
  entity: EntityFact,
  indexes: ProjectIndexes,
  bindings: FeatureBindings,
): Set<string> {
  const paths = new Set<string>();
  if (entity.javaFile) {
    paths.add(normalizePath(entity.javaFile));
  }

  for (const attr of indexes.attributesByEntityId.get(entity.id) ?? []) {
    paths.add(normalizePath(attr.provenance.file));
  }
  for (const rel of indexes.relationsByEntityId.get(entity.id) ?? []) {
    paths.add(normalizePath(rel.provenance.file));
  }

  const viewIds = bindings.viewsByEntityId.get(entity.id);
  if (viewIds) {
    for (const vid of viewIds) {
      const view = result.views.find((v) => v.id === vid);
      if (!view) {
        continue;
      }
      if (view.controllerFile) {
        paths.add(normalizePath(view.controllerFile));
      }
      if (view.descriptorFile) {
        paths.add(normalizePath(view.descriptorFile));
      }
    }
  }

  for (const opId of bindings.liquibaseOpIdsByEntityId.get(entity.id) ?? []) {
    const op = result.liquibaseOperations.find((o) => o.id === opId);
    if (op) {
      paths.add(normalizePath(op.provenance.file));
    }
  }

  for (const entryId of bindings.messageEntryIdsByEntityId.get(entity.id) ?? []) {
    const entry = result.messageEntries.find((e) => e.id === entryId);
    if (entry) {
      paths.add(normalizePath(entry.file));
    }
  }

  for (const menuId of bindings.menuItemIdsByEntityId.get(entity.id) ?? []) {
    const item = result.menuItems.find((m) => m.id === menuId);
    if (item) {
      paths.add(normalizePath(item.provenance.file));
    }
  }

  return paths;
}

function pathRelatesToEntity(
  path: string | undefined,
  entity: EntityFact,
  relatedPaths: Set<string>,
): boolean {
  if (!path) {
    return false;
  }
  const norm = normalizePath(path);
  if (relatedPaths.has(norm)) {
    return true;
  }
  const fqnPath = entity.fqn.replace(/\./g, '/');
  return norm.includes(fqnPath);
}

export function entityScopedGaps(
  result: ProjectScanResult,
  entity: EntityFact,
  relatedPaths: Set<string>,
): ScanGap[] {
  return result.gaps.filter(
    (g) =>
      pathRelatesToEntity(g.path, entity, relatedPaths) ||
      (g.provenance !== undefined && pathRelatesToEntity(g.provenance.file, entity, relatedPaths)),
  );
}

export function entityScopedUnresolved(
  result: ProjectScanResult,
  entity: EntityFact,
  relatedPaths: Set<string>,
): UnresolvedReference[] {
  return result.unresolved.filter(
    (u) =>
      u.symbol === entity.fqn ||
      u.symbol === entity.entityName ||
      pathRelatesToEntity(u.fromPath, entity, relatedPaths) ||
      (u.provenance !== undefined && pathRelatesToEntity(u.provenance.file, entity, relatedPaths)),
  );
}

export function entityScopedConflicts(
  result: ProjectScanResult,
  entityId: string,
): ScanConflict[] {
  return result.conflicts.filter((c) => c.nodeIds.includes(entityId));
}