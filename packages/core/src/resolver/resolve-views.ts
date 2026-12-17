import type {
  EntityFact,
  ScanConflict,
  UnresolvedReference,
  ViewDataContainerFact,
  ViewFact,
} from '../model/index.js';
import { entityNodeId } from '../model/index.js';
import { JavaSymbolIndex } from './java-symbol-index.js';

export interface ResolveViewsResult {
  views: ViewFact[];
  viewDataContainers: ViewDataContainerFact[];
  unresolved: UnresolvedReference[];
  conflicts: ScanConflict[];
}

export function resolveViewModel(
  views: ViewFact[],
  viewDataContainers: ViewDataContainerFact[],
  entities: EntityFact[],
): ResolveViewsResult {
  const index = new JavaSymbolIndex(entities);
  const unresolved: UnresolvedReference[] = [];
  const conflicts: ScanConflict[] = [];

  const resolvedViews = views.map((v) => ({ ...v }));

  for (const view of resolvedViews) {
    if (!view.entityHintFqn) {
      continue;
    }
    resolveEntityFqn(view.entityHintFqn, packageFromController(view), index, unresolved, {
      file: view.controllerFile ?? view.descriptorFile ?? '',
      line: view.provenance.line,
      fromPath: view.controllerFile ?? view.descriptorFile,
      symbol: view.entityHintFqn,
      context: 'view-entity-hint',
    });
  }

  const resolvedContainers = viewDataContainers.map((c) => ({ ...c }));

  for (const container of resolvedContainers) {
    if (!container.entityClassFqn) {
      continue;
    }
    const fqn = resolveEntityFqn(
      container.entityClassFqn,
      packageGuessFromEntityClass(container.entityClassFqn),
      index,
      unresolved,
      {
        file: container.provenance.file,
        line: container.provenance.line,
        fromPath: container.descriptorFile,
        symbol: container.entityClassFqn,
        context: 'view-data-container',
      },
    );
    if (fqn) {
      container.entityFqn = fqn;
      container.entityId = entityNodeId(fqn);
    }
  }

  const byViewId = new Map<string, ViewFact[]>();
  for (const view of resolvedViews) {
    if (!view.viewId || view.viewId.startsWith('descriptor:')) {
      continue;
    }
    if (view.viewId.startsWith('controller:')) {
      continue;
    }
    const group = byViewId.get(view.viewId) ?? [];
    group.push(view);
    byViewId.set(view.viewId, group);
  }

  for (const [viewId, group] of byViewId) {
    if (group.length > 1) {
      conflicts.push({
        kind: 'duplicate-view-id',
        message: `Duplicate view id "${viewId}" across ${group.length} controllers`,
        symbol: viewId,
        nodeIds: group.map((v) => v.id),
      });
    }
  }

  return {
    views: resolvedViews,
    viewDataContainers: resolvedContainers,
    unresolved,
    conflicts,
  };
}

function packageFromController(view: ViewFact): string {
  if (view.controllerFqn) {
    const last = view.controllerFqn.lastIndexOf('.');
    return last >= 0 ? view.controllerFqn.slice(0, last) : '';
  }
  return '';
}

function packageGuessFromEntityClass(entityClassFqn: string): string {
  const lastDot = entityClassFqn.lastIndexOf('.');
  if (lastDot < 0) {
    return '';
  }
  return entityClassFqn.slice(0, lastDot);
}

interface ResolveDiagContext {
  file: string;
  line: number;
  fromPath?: string;
  symbol: string;
  context: string;
}

function resolveEntityFqn(
  typeRef: string,
  ownerPackage: string,
  index: JavaSymbolIndex,
  unresolved: UnresolvedReference[],
  diag: ResolveDiagContext,
): string | undefined {
  const trimmed = typeRef.trim();
  if (!trimmed) {
    return undefined;
  }

  if (trimmed.includes('.')) {
    if (index.entityByFqn.has(trimmed)) {
      return trimmed;
    }
    unresolved.push({
      kind: 'missing-type',
      message: `Entity type not found in workspace: ${trimmed} (${diag.context})`,
      symbol: trimmed,
      fromPath: diag.fromPath,
      provenance: {
        file: diag.file,
        line: diag.line,
        confidence: 'explicit',
      },
    });
    return undefined;
  }

  const pkgCandidate =
    ownerPackage.length > 0 ? `${ownerPackage}.${trimmed}` : trimmed;
  if (index.entityByFqn.has(pkgCandidate)) {
    return pkgCandidate;
  }

  const pkgKey = `${ownerPackage}\0${trimmed}`;
  const inPkg = index.entitiesByPackageAndSimple.get(pkgKey);
  if (inPkg) {
    return inPkg.fqn;
  }

  const matches: EntityFact[] = [];
  for (const entity of index.entityByFqn.values()) {
    if (entity.fqn.endsWith(`.${trimmed}`)) {
      matches.push(entity);
    }
  }
  if (matches.length === 1) {
    return matches[0].fqn;
  }
  if (matches.length > 1) {
    unresolved.push({
      kind: 'unresolved-symbol',
      message: `Ambiguous entity type "${trimmed}" (${matches.length} candidates)`,
      symbol: trimmed,
      fromPath: diag.fromPath,
      provenance: {
        file: diag.file,
        line: diag.line,
        confidence: 'explicit',
      },
    });
    return undefined;
  }

  unresolved.push({
    kind: 'missing-type',
    message: `Entity type not found in workspace: ${trimmed} (${diag.context})`,
    symbol: trimmed,
    fromPath: diag.fromPath,
    provenance: {
      file: diag.file,
      line: diag.line,
      confidence: 'explicit',
    },
  });
  return undefined;
}