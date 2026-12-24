import type { EntityFact, ProjectScanResult, ViewFact } from '../model/index.js';
import { buildFeatureBindings } from '../linking/feature-linking.js';
import { buildProjectIndexes } from '../indexes/project-indexes.js';
import { collectViewRelatedPaths } from '../context/view-issues.js';
import { resolveViewPrimaryEntityId } from '../linking/entity-view-relation.js';
import {
  isLogicalNavigationView,
  viewMenuEntryExpectation,
} from '../roles/role-menu-checks.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';

import {
  buildPathIgnoreFn,
  countSourceLines,
  readSourceText,
  type PathIgnoreFn,
} from './metrics-paths.js';

export type TableLensAnomalyCode =
  | 'overloaded-entity'
  | 'no-views'
  | 'no-role-policy'
  | 'high-coupling'
  | 'large-view'
  | 'unreferenced-view';

export interface TableLensAnomaly {
  code: TableLensAnomalyCode;
  detail: string;
  observed: number;
  threshold: number;
}

export interface TableLensThresholds {
  overloadedEntityAttributeCount: number;
  highCouplingRelationCount: number;
  largeViewLoc: number;
  largeViewDataContainerCount: number;
  largeViewActionCount: number;
}

export const DEFAULT_TABLE_LENS_THRESHOLDS: TableLensThresholds = {
  overloadedEntityAttributeCount: 25,
  highCouplingRelationCount: 8,
  largeViewLoc: 400,
  largeViewDataContainerCount: 4,
  largeViewActionCount: 12,
};

export interface TableLensEntityRow {
  id: string;
  name: string;
  module: string;
  attributeCount: number;
  relationCount: number;
  viewCount: number;
  roleCount: number;
  changesetCount: number;
  findingCount: number;
  loc: number;
  anomalies: TableLensAnomaly[];
}

export interface TableLensViewRow {
  id: string;
  viewId: string;
  module: string;
  entityName?: string;
  dataContainerCount: number;
  actionCount: number;
  roleCount: number;
  findingCount: number;
  loc: number;
  anomalies: TableLensAnomaly[];
}

export interface TableLensColumnMax {
  attributeCount: number;
  relationCount: number;
  viewCount: number;
  roleCount: number;
  changesetCount: number;
  findingCount: number;
  loc: number;
  dataContainerCount: number;
  actionCount: number;
}

export interface TableLensSummary {
  totals: {
    entities: number;
    views: number;
    modules: number;
    roles: number;
  };
  max: {
    entity: TableLensColumnMax;
    view: TableLensColumnMax;
  };
  anomalyCounts: Record<TableLensAnomalyCode, number>;
}

export interface TableLensMetrics {
  thresholds: TableLensThresholds;
  entities: TableLensEntityRow[];
  views: TableLensViewRow[];
  summary: TableLensSummary;
}

export interface BuildTableLensMetricsOptions {
  thresholds?: Partial<TableLensThresholds>;
  includeWildcardRoles?: boolean;
  /** When true (default), `.cursorignore` paths yield `loc: 0` and are not read from disk. */
  respectCursorIgnore?: boolean;
}

function mergeThresholds(partial?: Partial<TableLensThresholds>): TableLensThresholds {
  return { ...DEFAULT_TABLE_LENS_THRESHOLDS, ...partial };
}

function emptyColumnMax(): TableLensColumnMax {
  return {
    attributeCount: 0,
    relationCount: 0,
    viewCount: 0,
    roleCount: 0,
    changesetCount: 0,
    findingCount: 0,
    loc: 0,
    dataContainerCount: 0,
    actionCount: 0,
  };
}

function bumpMax(target: TableLensColumnMax, source: TableLensColumnMax): void {
  for (const key of Object.keys(target) as (keyof TableLensColumnMax)[]) {
    target[key] = Math.max(target[key], source[key]);
  }
}

function entitySkipsViewAnomalies(entity: EntityFact): boolean {
  return entity.isMappedSuperclass || entity.isEmbeddable;
}

function isWildcardRoleForEntity(
  model: ProjectScanResult,
  roleId: string,
  includeWildcard: boolean,
): boolean {
  if (includeWildcard) {
    return false;
  }
  for (const p of model.roleEntityPolicies) {
    if (p.roleId === roleId && p.wildcardEntity) {
      return true;
    }
  }
  for (const p of model.roleEntityAttributePolicies) {
    if (p.roleId === roleId && p.wildcardEntity) {
      return true;
    }
  }
  return false;
}

function countEntityRoles(
  model: ProjectScanResult,
  entityId: string,
  bindings: ReturnType<typeof buildFeatureBindings>,
  includeWildcard: boolean,
): number {
  const ids = new Set(bindings.rolesByEntityId.get(entityId) ?? []);
  if (includeWildcard) {
    for (const role of model.roles) {
      if (isWildcardRoleForEntity(model, role.id, false)) {
        ids.add(role.id);
      }
    }
  } else {
    for (const id of [...ids]) {
      if (isWildcardRoleForEntity(model, id, includeWildcard)) {
        ids.delete(id);
      }
    }
  }
  return ids.size;
}

function countViewRoles(
  model: ProjectScanResult,
  view: ViewFact,
  includeWildcard: boolean,
): number {
  const matched = new Set<string>();
  for (const policy of model.roleViewPolicies) {
    const wildcard =
      policy.wildcardViews || policy.viewIds.some((id) => id.trim() === '*');
    if (wildcard) {
      if (includeWildcard) {
        matched.add(policy.roleId);
      }
      continue;
    }
    if (policy.viewIds.includes(view.viewId) || policy.resolvedViewIds.includes(view.viewId)) {
      matched.add(policy.roleId);
    }
  }
  return matched.size;
}

function changesetCountForEntity(
  model: ProjectScanResult,
  entityId: string,
  bindings: ReturnType<typeof buildFeatureBindings>,
): number {
  const opIds = bindings.liquibaseOpIdsByEntityId.get(entityId);
  if (!opIds || opIds.size === 0) {
    return 0;
  }
  const changesets = new Set<string>();
  const opById = new Map(model.liquibaseOperations.map((o) => [o.id, o]));
  for (const opId of opIds) {
    const op = opById.get(opId);
    if (op) {
      changesets.add(op.changesetFactId);
    }
  }
  return changesets.size;
}

function countViewActions(descriptorSource: string | undefined): number {
  if (!descriptorSource) {
    return 0;
  }
  const matches = descriptorSource.match(/<action[\s>/]/gi);
  return matches?.length ?? 0;
}

function viewLoc(
  workspaceRoot: string,
  view: ViewFact,
  isIgnored: PathIgnoreFn,
): number {
  const controller = countSourceLines(workspaceRoot, view.controllerFile, isIgnored);
  const descriptor = countSourceLines(workspaceRoot, view.descriptorFile, isIgnored);
  if (controller > 0 && descriptor > 0) {
    return controller + descriptor;
  }
  return Math.max(controller, descriptor);
}

function viewFindings(
  model: ProjectScanResult,
  view: ViewFact,
  indexes: ReturnType<typeof buildProjectIndexes>,
): number {
  const { relatedPaths } = collectViewRelatedPaths(model, view, indexes);
  let count = 0;
  for (const d of model.diagnostics) {
    const file = normalizeWorkspaceRelativePath(d.provenance.file);
    if (relatedPaths.has(file) || d.subject === view.viewId) {
      count += 1;
    }
  }
  return count;
}

function menuReferencedViewIds(model: ProjectScanResult): Set<string> {
  const ids = new Set<string>();
  for (const item of model.menuItems) {
    const vid = item.resolvedViewId ?? item.viewId;
    if (vid) {
      ids.add(vid);
    }
  }
  return ids;
}

function detectEntityAnomalies(
  entity: EntityFact,
  row: Omit<TableLensEntityRow, 'anomalies'>,
  thresholds: TableLensThresholds,
  couplingTotal: number,
): TableLensAnomaly[] {
  const anomalies: TableLensAnomaly[] = [];

  if (row.attributeCount >= thresholds.overloadedEntityAttributeCount) {
    anomalies.push({
      code: 'overloaded-entity',
      detail: `attributeCount ${row.attributeCount} >= ${thresholds.overloadedEntityAttributeCount}`,
      observed: row.attributeCount,
      threshold: thresholds.overloadedEntityAttributeCount,
    });
  }
  if (!entitySkipsViewAnomalies(entity) && row.viewCount === 0) {
    anomalies.push({
      code: 'no-views',
      detail: 'viewCount is 0',
      observed: 0,
      threshold: 1,
    });
  }
  if (!entitySkipsViewAnomalies(entity) && row.roleCount === 0) {
    anomalies.push({
      code: 'no-role-policy',
      detail: 'roleCount is 0 (wildcard roles excluded)',
      observed: 0,
      threshold: 1,
    });
  }
  if (couplingTotal >= thresholds.highCouplingRelationCount) {
    anomalies.push({
      code: 'high-coupling',
      detail: `relationCount ${couplingTotal} >= ${thresholds.highCouplingRelationCount}`,
      observed: couplingTotal,
      threshold: thresholds.highCouplingRelationCount,
    });
  }
  return anomalies;
}

function shouldFlagUnreferencedView(
  view: ViewFact,
  model: ProjectScanResult,
  workspaceRoot: string,
  isIgnored: PathIgnoreFn,
  menuReferenced: boolean,
): boolean {
  if (menuReferenced || !isLogicalNavigationView(view)) {
    return false;
  }
  return viewMenuEntryExpectation(view, model, workspaceRoot, isIgnored) === 'required';
}

function detectViewAnomalies(
  view: ViewFact,
  row: Omit<TableLensViewRow, 'anomalies'>,
  thresholds: TableLensThresholds,
  model: ProjectScanResult,
  workspaceRoot: string,
  isIgnored: PathIgnoreFn,
  menuReferenced: boolean,
): TableLensAnomaly[] {
  const anomalies: TableLensAnomaly[] = [];
  if (row.loc >= thresholds.largeViewLoc) {
    anomalies.push({
      code: 'large-view',
      detail: `loc ${row.loc} >= ${thresholds.largeViewLoc}`,
      observed: row.loc,
      threshold: thresholds.largeViewLoc,
    });
  }
  if (row.dataContainerCount >= thresholds.largeViewDataContainerCount) {
    anomalies.push({
      code: 'large-view',
      detail: `dataContainerCount ${row.dataContainerCount} >= ${thresholds.largeViewDataContainerCount}`,
      observed: row.dataContainerCount,
      threshold: thresholds.largeViewDataContainerCount,
    });
  }
  if (row.actionCount >= thresholds.largeViewActionCount) {
    anomalies.push({
      code: 'large-view',
      detail: `actionCount ${row.actionCount} >= ${thresholds.largeViewActionCount}`,
      observed: row.actionCount,
      threshold: thresholds.largeViewActionCount,
    });
  }
  if (shouldFlagUnreferencedView(view, model, workspaceRoot, isIgnored, menuReferenced)) {
    anomalies.push({
      code: 'unreferenced-view',
      detail: 'routed list view with no menu.xml item (same rules as view-missing-menu-item)',
      observed: 0,
      threshold: 1,
    });
  }
  return anomalies;
}

export function buildTableLensMetrics(
  projectRoot: string,
  model: ProjectScanResult,
  options?: BuildTableLensMetricsOptions,
): TableLensMetrics {
  const thresholds = mergeThresholds(options?.thresholds);
  const includeWildcard = options?.includeWildcardRoles === true;
  const respectCursorIgnore = options?.respectCursorIgnore !== false;
  const workspaceRoot = projectRoot;
  const isIgnored = buildPathIgnoreFn(workspaceRoot, respectCursorIgnore);

  const indexes = buildProjectIndexes(model);
  const bindings = buildFeatureBindings(model, indexes);
  const menuViews = menuReferencedViewIds(model);

  const moduleNameById = new Map(model.modules.map((m) => [m.id, m.name]));

  const entityRows: TableLensEntityRow[] = [];
  const entityMax = emptyColumnMax();

  for (const entity of [...model.entities].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
    const attributes = indexes.attributesByEntityId.get(entity.id) ?? [];
    const relations = indexes.relationsByEntityId.get(entity.id) ?? [];
    const incoming = indexes.incomingRelationsByEntityId.get(entity.id) ?? [];
    const couplingTotal = relations.length + incoming.length;
    const viewCount = bindings.viewsByEntityId.get(entity.id)?.size ?? 0;
    const roleCount = countEntityRoles(model, entity.id, bindings, includeWildcard);
    const changesetCount = changesetCountForEntity(model, entity.id, bindings);
    const findingCount = bindings.diagnosticsByEntityId.get(entity.id)?.size ?? 0;
    const loc = countSourceLines(workspaceRoot, entity.javaFile, isIgnored);

    const partial = {
      id: entity.id,
      name: entity.entityName || entity.fqn,
      module: moduleNameById.get(entity.moduleId) ?? entity.moduleId,
      attributeCount: attributes.length,
      relationCount: relations.length,
      viewCount,
      roleCount,
      changesetCount,
      findingCount,
      loc,
    };

    const row: TableLensEntityRow = {
      ...partial,
      anomalies: detectEntityAnomalies(entity, partial, thresholds, couplingTotal),
    };
    entityRows.push(row);

    bumpMax(entityMax, {
      attributeCount: row.attributeCount,
      relationCount: row.relationCount,
      viewCount: row.viewCount,
      roleCount: row.roleCount,
      changesetCount: row.changesetCount,
      findingCount: row.findingCount,
      loc: row.loc,
      dataContainerCount: 0,
      actionCount: 0,
    });
  }

  const viewRows: TableLensViewRow[] = [];
  const viewMax = emptyColumnMax();

  for (const view of [...model.views].sort((a, b) => a.viewId.localeCompare(b.viewId))) {
    const containers = indexes.containersByViewId.get(view.viewId) ?? [];
    let entityName: string | undefined;
    const primaryEntityId = resolveViewPrimaryEntityId(indexes, view);
    if (primaryEntityId) {
      entityName = indexes.entityById.get(primaryEntityId)?.entityName;
    }
    if (!entityName) {
      for (const dc of containers) {
        if (dc.entityId) {
          entityName = indexes.entityById.get(dc.entityId)?.entityName;
          if (entityName) {
            break;
          }
        }
      }
    }

    const descriptorText = readSourceText(workspaceRoot, view.descriptorFile, isIgnored);
    const actionCount = countViewActions(descriptorText);
    const loc = viewLoc(workspaceRoot, view, isIgnored);
    const roleCount = countViewRoles(model, view, includeWildcard);
    const findingCount = viewFindings(model, view, indexes);
    const dataContainerCount = containers.length;

    const partial = {
      id: view.id,
      viewId: view.viewId,
      module: moduleNameById.get(view.moduleId) ?? view.moduleId,
      entityName,
      dataContainerCount,
      actionCount,
      roleCount,
      findingCount,
      loc,
    };

    const row: TableLensViewRow = {
      ...partial,
      anomalies: detectViewAnomalies(
        view,
        partial,
        thresholds,
        model,
        workspaceRoot,
        isIgnored,
        menuViews.has(view.viewId),
      ),
    };
    viewRows.push(row);

    bumpMax(viewMax, {
      attributeCount: 0,
      relationCount: 0,
      viewCount: 0,
      roleCount: row.roleCount,
      changesetCount: 0,
      findingCount: row.findingCount,
      loc: row.loc,
      dataContainerCount: row.dataContainerCount,
      actionCount: row.actionCount,
    });
  }

  const anomalyCounts: Record<TableLensAnomalyCode, number> = {
    'overloaded-entity': 0,
    'no-views': 0,
    'no-role-policy': 0,
    'high-coupling': 0,
    'large-view': 0,
    'unreferenced-view': 0,
  };
  for (const row of entityRows) {
    for (const a of row.anomalies) {
      anomalyCounts[a.code] += 1;
    }
  }
  for (const row of viewRows) {
    for (const a of row.anomalies) {
      anomalyCounts[a.code] += 1;
    }
  }

  return {
    thresholds,
    entities: entityRows,
    views: viewRows,
    summary: {
      totals: {
        entities: entityRows.length,
        views: viewRows.length,
        modules: model.modules.length,
        roles: model.roles.length,
      },
      max: {
        entity: entityMax,
        view: viewMax,
      },
      anomalyCounts,
    },
  };
}