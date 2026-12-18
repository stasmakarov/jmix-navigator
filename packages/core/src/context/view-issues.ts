import type {
  ProjectScanResult,
  ScanConflict,
  ScanGap,
  ScanGapKind,
  ScanUnresolvedKind,
  UnresolvedReference,
  ViewFact,
} from '../model/index.js';

import type { ProjectIndexes } from '../indexes/project-indexes.js';

const VIEW_LINKAGE_KINDS = new Set<ScanUnresolvedKind | ScanGapKind>([
  'missing-resource',
  'broken-reference',
]);

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/');
}

/** Repo-relative paths tied to a view slice (descriptor, controller, related entity Java files). */
export function collectViewRelatedPaths(
  _result: ProjectScanResult,
  view: ViewFact,
  indexes: ProjectIndexes,
): { relatedPaths: Set<string>; relatedEntityIds: Set<string> } {
  const relatedPaths = new Set<string>();
  const relatedEntityIds = new Set<string>();

  if (view.controllerFile) {
    relatedPaths.add(normalizePath(view.controllerFile));
  }
  if (view.descriptorFile) {
    relatedPaths.add(normalizePath(view.descriptorFile));
  }

  for (const dc of indexes.containersByViewId.get(view.viewId) ?? []) {
    relatedPaths.add(normalizePath(dc.provenance.file));
    if (dc.entityId) {
      relatedEntityIds.add(dc.entityId);
      const entity = indexes.entityById.get(dc.entityId);
      if (entity?.javaFile) {
        relatedPaths.add(normalizePath(entity.javaFile));
      }
    }
  }

  if (view.entityHintFqn) {
    const ent = indexes.entityByFqn.get(view.entityHintFqn);
    if (ent) {
      relatedEntityIds.add(ent.id);
      if (ent.javaFile) {
        relatedPaths.add(normalizePath(ent.javaFile));
      }
    }
  }

  return { relatedPaths, relatedEntityIds };
}

function pathInRelated(path: string | undefined, relatedPaths: Set<string>): boolean {
  if (!path) {
    return false;
  }
  return relatedPaths.has(normalizePath(path));
}

export function viewScopedGaps(
  result: ProjectScanResult,
  view: ViewFact,
  relatedPaths: Set<string>,
): ScanGap[] {
  return result.gaps.filter((g) => {
    if (pathInRelated(g.path, relatedPaths)) {
      return true;
    }
    if (g.provenance && pathInRelated(g.provenance.file, relatedPaths)) {
      return true;
    }
    if (g.path && (g.path === view.controllerFile || g.path === view.descriptorFile)) {
      return true;
    }
    return false;
  });
}

export function viewScopedUnresolved(
  result: ProjectScanResult,
  view: ViewFact,
  relatedPaths: Set<string>,
): UnresolvedReference[] {
  return result.unresolved.filter((u) => {
    if (u.symbol === view.viewId || u.symbol === view.descriptorPath) {
      return true;
    }
    if (pathInRelated(u.fromPath, relatedPaths)) {
      return true;
    }
    if (u.provenance && pathInRelated(u.provenance.file, relatedPaths)) {
      return true;
    }
    if (VIEW_LINKAGE_KINDS.has(u.kind)) {
      return (
        pathInRelated(u.fromPath, relatedPaths) ||
        pathInRelated(u.provenance?.file, relatedPaths)
      );
    }
    return false;
  });
}

export function viewScopedConflicts(
  result: ProjectScanResult,
  view: ViewFact,
): ScanConflict[] {
  return result.conflicts.filter(
    (c) =>
      c.nodeIds.includes(view.id) ||
      (c.kind === 'duplicate-view-id' && c.symbol === view.viewId),
  );
}