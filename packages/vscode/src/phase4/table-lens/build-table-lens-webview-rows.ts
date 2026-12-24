import type {
  ProjectScanResult,
  TableLensAnomaly,
  TableLensEntityRow,
  TableLensMetrics,
  TableLensViewRow,
} from '@jmix-navigator/core';

export type TableLensRowKind = 'entity' | 'view' | 'role' | 'module';

export interface TableLensWebviewRow {
  kind: TableLensRowKind;
  id: string;
  name: string;
  module: string;
  metrics: Record<string, number>;
  anomalies: TableLensAnomaly[];
  sourceFile?: string;
  sourceLine?: number;
}

function entityRow(r: TableLensEntityRow, scan: ProjectScanResult): TableLensWebviewRow {
  const ent = scan.entities.find((e) => e.id === r.id);
  return {
    kind: 'entity',
    id: r.id,
    name: r.name,
    module: r.module,
    metrics: {
      attributes: r.attributeCount,
      relations: r.relationCount,
      views: r.viewCount,
      roles: r.roleCount,
      changesets: r.changesetCount,
      findings: r.findingCount,
      loc: r.loc,
    },
    anomalies: r.anomalies,
    sourceFile: ent?.javaFile,
    sourceLine: 1,
  };
}

function viewRow(r: TableLensViewRow, scan: ProjectScanResult): TableLensWebviewRow {
  const view = scan.views.find((v) => v.id === r.id);
  const file = view?.descriptorFile ?? view?.controllerFile;
  return {
    kind: 'view',
    id: r.id,
    name: r.viewId,
    module: r.module,
    metrics: {
      containers: r.dataContainerCount,
      actions: r.actionCount,
      roles: r.roleCount,
      findings: r.findingCount,
      loc: r.loc,
    },
    anomalies: r.anomalies,
    sourceFile: file,
    sourceLine: 1,
  };
}

function moduleRows(scan: ProjectScanResult, metrics: TableLensMetrics): TableLensWebviewRow[] {
  return scan.modules.map((mod) => {
    const ents = metrics.entities.filter((e) => e.module === mod.name).length;
    const views = metrics.views.filter((v) => v.module === mod.name).length;
    return {
      kind: 'module' as const,
      id: mod.id,
      name: mod.name,
      module: mod.name,
      metrics: { entities: ents, views },
      anomalies: [],
      sourceFile: mod.buildFile,
      sourceLine: 1,
    };
  });
}

function roleRows(scan: ProjectScanResult): TableLensWebviewRow[] {
  return scan.roles.map((role) => {
    const entityPolicies = scan.roleEntityPolicies.filter((p) => p.roleId === role.id).length;
    const viewPolicies = scan.roleViewPolicies.filter((p) => p.roleId === role.id).length;
    const menuPolicies = scan.roleMenuPolicies.filter((p) => p.roleId === role.id).length;
    const wildcard =
      scan.roleEntityPolicies.some((p) => p.roleId === role.id && p.wildcardEntity) ||
      scan.roleViewPolicies.some((p) => p.roleId === role.id && p.wildcardViews);
    return {
      kind: 'role' as const,
      id: role.id,
      name: role.code || role.fqn,
      module: '',
      metrics: {
        entityPolicies,
        viewPolicies,
        menuPolicies,
      },
      anomalies: wildcard
        ? [
            {
              code: 'no-role-policy',
              detail: 'wildcard grant (hidden in focus graph by default)',
              observed: 1,
              threshold: 1,
            },
          ]
        : [],
      sourceFile: role.javaFile,
      sourceLine: 1,
    };
  });
}

export function buildTableLensWebviewRows(
  metrics: TableLensMetrics,
  scan: ProjectScanResult,
  includeWildcardRoles: boolean,
): TableLensWebviewRow[] {
  const entities = metrics.entities.map((r) => entityRow(r, scan));
  const views = metrics.views.map((r) => viewRow(r, scan));
  const roles = roleRows(scan).filter((r) => {
    if (includeWildcardRoles) {
      return true;
    }
    return !r.anomalies.some((a) => a.detail.includes('wildcard'));
  });
  const modules = moduleRows(scan, metrics);
  return [...entities, ...views, ...roles, ...modules];
}

export function columnKeysForKind(kind: TableLensRowKind): string[] {
  switch (kind) {
    case 'entity':
      return ['attributes', 'relations', 'views', 'roles', 'changesets', 'findings', 'loc'];
    case 'view':
      return ['containers', 'actions', 'roles', 'findings', 'loc'];
    case 'role':
      return ['entityPolicies', 'viewPolicies', 'menuPolicies'];
    case 'module':
      return ['entities', 'views'];
    default:
      return [];
  }
}