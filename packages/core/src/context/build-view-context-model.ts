import { SCHEMA_VERSION, type ProjectScanResult } from '../model/index.js';
import { buildProjectIndexes } from '../indexes/project-indexes.js';
import { toProvenanceRef } from './provenance-ref.js';
import type {
  ViewContextDataContainerRow,
  ViewContextDiagnostics,
  ViewContextModel,
  ViewContextRolePolicyRow,
  ViewContextRoleRow,
  ViewPolicyGrantKind,
} from './view-context-types.js';
import type { EntityCardMenuLink, EntityCardScanIssueRow } from './entity-card-types.js';
import {
  collectViewRelatedPaths,
  viewScopedConflicts,
  viewScopedGaps,
  viewScopedUnresolved,
} from './view-issues.js';

const VIEW_DIAGNOSTIC_RULES = new Set(['missing-message-key', 'column-not-in-liquibase']);

function viewPolicyGrantKind(
  policy: { wildcardViews?: boolean; viewIds: string[]; declarationSite?: 'type' | 'method' },
  viewId: string,
): ViewPolicyGrantKind | undefined {
  if (policy.wildcardViews) {
    return 'wildcard';
  }
  if (!policy.viewIds.includes(viewId)) {
    return undefined;
  }
  return policy.declarationSite === 'method' ? 'explicit' : 'inherited';
}

function buildRoles(result: ProjectScanResult, viewId: string): ViewContextRoleRow[] {
  const rows: ViewContextRoleRow[] = [];

  for (const role of [...result.roles].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
    const policies: ViewContextRolePolicyRow[] = [];

    for (const p of result.roleViewPolicies.filter((x) => x.roleId === role.id)) {
      const grantKind = viewPolicyGrantKind(p, viewId);
      if (!grantKind) {
        continue;
      }
      const listedIds = p.wildcardViews
        ? ['*']
        : p.viewIds.filter((id) => id !== '*' && !id.includes('*'));
      policies.push({
        grantKind,
        viewIds: listedIds.length > 0 ? listedIds : p.viewIds,
        summary:
          grantKind === 'wildcard'
            ? 'ViewPolicy: * (all views)'
            : `ViewPolicy: ${p.viewIds.join(', ')}`,
        provenance: toProvenanceRef(p.provenance),
      });
    }

    if (policies.length === 0) {
      continue;
    }

    rows.push({
      roleId: role.id,
      code: role.code ?? role.fqn.split('.').pop() ?? role.fqn,
      roleKind: role.roleKind,
      fqn: role.fqn,
      policies,
      provenance: toProvenanceRef(role.provenance),
    });
  }

  return rows;
}

function buildMenuItems(result: ProjectScanResult, viewId: string): EntityCardMenuLink[] {
  const items: EntityCardMenuLink[] = [];
  for (const item of result.menuItems) {
    if (item.menuItemKind === 'separator') {
      continue;
    }
    const linked = item.resolvedViewId ?? item.viewId;
    if (linked !== viewId) {
      continue;
    }
    items.push({
      title: item.title ?? item.itemId,
      itemId: item.itemId,
      viewId: linked,
      provenance: toProvenanceRef(item.provenance),
    });
  }
  items.sort((a, b) => a.itemId.localeCompare(b.itemId));
  return items;
}

function buildDiagnostics(
  result: ProjectScanResult,
  relatedPaths: Set<string>,
  relatedEntityIds: Set<string>,
  viewNodeId: string,
): ViewContextDiagnostics {
  const diagnosticApplies = (ruleId: string, provenanceFile: string | undefined, entityId?: string): boolean => {
    if (!VIEW_DIAGNOSTIC_RULES.has(ruleId)) {
      return false;
    }
    if (ruleId === 'missing-message-key') {
      return provenanceFile !== undefined && relatedPaths.has(provenanceFile.replace(/\\/g, '/'));
    }
    if (ruleId === 'column-not-in-liquibase') {
      return entityId !== undefined && relatedEntityIds.has(entityId);
    }
    return false;
  };

  const violations = result.diagnostics
    .filter(
      (d) =>
        d.status === 'violation' &&
        diagnosticApplies(d.ruleId, d.provenance.file, d.entityId),
    )
    .map((d) => ({
      ruleId: d.ruleId,
      subject: d.subject,
      message: d.message,
      status: d.status,
      provenance: toProvenanceRef(d.provenance),
    }));

  const unknown = result.diagnostics
    .filter(
      (d) =>
        d.status === 'unknown' &&
        diagnosticApplies(d.ruleId, d.provenance.file, d.entityId),
    )
    .map((d) => ({
      ruleId: d.ruleId,
      subject: d.subject,
      message: d.message,
      status: d.status,
      provenance: toProvenanceRef(d.provenance),
    }));

  const view = result.views.find((v) => v.id === viewNodeId);
  const gaps = view ? viewScopedGaps(result, view, relatedPaths) : [];

  const parseErrors: EntityCardScanIssueRow[] = gaps
    .filter((g) => g.kind === 'parse-error')
    .map((g) => ({
      kind: g.kind,
      message: g.message,
      path: g.path,
      provenance: g.provenance ? toProvenanceRef(g.provenance) : undefined,
    }));

  const otherGaps: EntityCardScanIssueRow[] = gaps
    .filter((g) => g.kind !== 'parse-error')
    .map((g) => ({
      kind: g.kind,
      message: g.message,
      path: g.path,
      provenance: g.provenance ? toProvenanceRef(g.provenance) : undefined,
    }));

  const unresolved: EntityCardScanIssueRow[] = view
    ? viewScopedUnresolved(result, view, relatedPaths).map((u) => ({
        kind: u.kind,
        message: u.message,
        symbol: u.symbol,
        provenance: u.provenance ? toProvenanceRef(u.provenance) : undefined,
        path: u.fromPath,
      }))
    : [];

  const conflicts: EntityCardScanIssueRow[] = view
    ? viewScopedConflicts(result, view).map((c) => ({
        kind: c.kind,
        message: c.message,
        symbol: c.symbol,
        provenance: c.provenance ? toProvenanceRef(c.provenance) : undefined,
      }))
    : [];

  return {
    violations,
    unknown,
    parseErrors,
    otherGaps,
    unresolved,
    conflicts,
  };
}

export function buildViewContextModel(
  result: ProjectScanResult,
  viewNodeId: string,
): ViewContextModel | undefined {
  const view = result.views.find((v) => v.id === viewNodeId);
  if (!view) {
    return undefined;
  }

  const indexes = buildProjectIndexes(result);
  const { relatedPaths, relatedEntityIds } = collectViewRelatedPaths(result, view, indexes);
  const moduleName = indexes.moduleNameById.get(view.moduleId);

  const dataContainers: ViewContextDataContainerRow[] = (
    indexes.containersByViewId.get(view.viewId) ?? []
  ).map((dc) => ({
    containerId: dc.containerId,
    containerKind: dc.containerKind,
    entityFqn: dc.entityFqn ?? dc.entityClassFqn,
    entityId: dc.entityId,
    collection: dc.collection,
    property: dc.property,
    provenance: toProvenanceRef(dc.provenance),
  }));

  return {
    schemaVersion: SCHEMA_VERSION,
    viewNodeId: view.id,
    header: {
      viewId: view.viewId,
      route: view.route,
      controllerFqn: view.controllerFqn,
      controllerFile: view.controllerFile,
      controllerPath: view.controllerFile,
      descriptorPath: view.descriptorPath,
      descriptorFile: view.descriptorFile,
      moduleName,
      orphanDescriptor: view.orphanDescriptor,
      controllerProvenance: toProvenanceRef(view.provenance),
      descriptorProvenance: view.descriptorProvenance
        ? toProvenanceRef(view.descriptorProvenance)
        : undefined,
    },
    dataContainers,
    roles: buildRoles(result, view.viewId),
    menuItems: buildMenuItems(result, view.viewId),
    diagnostics: buildDiagnostics(result, relatedPaths, relatedEntityIds, view.id),
  };
}