import { buildViewContextModel } from '../context/build-view-context-model.js';
import type { EntityCardMenuLink } from '../context/entity-card-types.js';
import type { ViewContextRoleRow, ViewPolicyGrantKind } from '../context/view-context-types.js';
import type { ProjectScanResult } from '../model/index.js';

export interface RolesForViewRoleRow {
  roleId: string;
  code: string;
  name?: string;
  roleKind: string;
  fqn: string;
  roleSource: ViewContextRoleRow['provenance'];
  policies: Array<{
    grantKind: ViewPolicyGrantKind;
    viewIds: string[];
    summary: string;
    provenance: ViewContextRoleRow['policies'][0]['provenance'];
  }>;
}

export interface ListRolesForViewResult {
  viewNodeId: string;
  viewId: string;
  matchCount: number;
  roles: RolesForViewRoleRow[];
  menuItems: EntityCardMenuLink[];
  truncated: boolean;
}

export interface ListRolesForViewOptions {
  limit?: number;
}

export function listRolesForView(
  result: ProjectScanResult,
  viewNodeId: string,
  options?: ListRolesForViewOptions,
): ListRolesForViewResult | undefined {
  const model = buildViewContextModel(result, viewNodeId);
  if (!model) {
    return undefined;
  }

  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
  const allRoles: RolesForViewRoleRow[] = model.roles.map((role) => ({
    roleId: role.roleId,
    code: role.code,
    roleKind: role.roleKind,
    fqn: role.fqn,
    roleSource: role.provenance,
    policies: role.policies.map((p) => ({
      grantKind: p.grantKind,
      viewIds: p.viewIds,
      summary: p.summary,
      provenance: p.provenance,
    })),
  }));

  const truncated = allRoles.length > limit;
  return {
    viewNodeId: model.viewNodeId,
    viewId: model.header.viewId,
    matchCount: allRoles.length,
    roles: allRoles.slice(0, limit),
    menuItems: model.menuItems,
    truncated,
  };
}