import {
  beanNodeId,
  changesetNodeId,
  entityNodeId,
  moduleNodeId,
  roleNodeId,
  viewNodeId,
  type ProjectScanResult,
} from '@jmix-navigator/core';

function isWildcardRoleHidden(scan: ProjectScanResult, roleId: string): boolean {
  for (const p of scan.roleEntityPolicies) {
    if (p.roleId === roleId && p.wildcardEntity) {
      return true;
    }
  }
  for (const p of scan.roleEntityAttributePolicies) {
    if (p.roleId === roleId && p.wildcardEntity) {
      return true;
    }
  }
  for (const p of scan.roleViewPolicies) {
    if (p.roleId === roleId && p.wildcardViews) {
      return true;
    }
  }
  for (const p of scan.roleMenuPolicies) {
    if (p.roleId === roleId && p.wildcardMenus) {
      return true;
    }
  }
  return false;
}

export interface FocusCandidate {
  id: string;
  label: string;
  kind: string;
}

export function listFocusCandidatesFromScan(scan: ProjectScanResult): FocusCandidate[] {
  const out: FocusCandidate[] = [];

  for (const mod of [...scan.modules].sort((a, b) => a.name.localeCompare(b.name))) {
    out.push({
      id: moduleNodeId(mod.name),
      label: mod.name,
      kind: 'module',
    });
  }

  for (const e of [...scan.entities].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
    out.push({
      id: entityNodeId(e.fqn),
      label: e.entityName || e.fqn,
      kind: 'entity',
    });
  }

  for (const v of [...scan.views].sort((a, b) => a.viewId.localeCompare(b.viewId))) {
    out.push({
      id: viewNodeId(v.viewId),
      label: v.viewId,
      kind: 'view',
    });
  }

  for (const r of [...scan.roles].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
    if (isWildcardRoleHidden(scan, r.id)) {
      continue;
    }
    out.push({
      id: roleNodeId(r.fqn),
      label: r.code || r.fqn,
      kind: 'role',
    });
  }

  for (const b of [...scan.beans].sort((a, c) => a.fqn.localeCompare(c.fqn))) {
    out.push({
      id: beanNodeId(b.fqn),
      label: b.fqn,
      kind: 'service',
    });
  }

  for (const cs of [...scan.liquibaseChangesets].sort((a, b) => {
    const file = a.file.localeCompare(b.file);
    return file !== 0 ? file : a.changesetId.localeCompare(b.changesetId);
  })) {
    out.push({
      id: changesetNodeId(cs.file, cs.changesetId, cs.author),
      label: `${cs.changesetId} (${cs.author})`,
      kind: 'changeset',
    });
  }

  return out;
}