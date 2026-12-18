import type { ProjectScanResult } from '../model/index.js';
import { toProvenanceRef } from '../context/provenance-ref.js';
import type { ProvenanceRef } from '../context/entity-card-types.js';

export type EntityRoleGrantKind = 'explicit' | 'wildcard';

export interface EntityRoleAttributePolicyRow {
  attributes: string[];
  action?: string;
  grantKind: EntityRoleGrantKind;
  provenance: ProvenanceRef;
}

export interface RolesForEntityRow {
  roleId: string;
  code: string;
  name?: string;
  roleKind: string;
  fqn: string;
  roleSource: ProvenanceRef;
  grantKind: EntityRoleGrantKind;
  actions: string[];
  attributePolicies: EntityRoleAttributePolicyRow[];
}

export interface ListRolesForEntityResult {
  entityId: string;
  matchCount: number;
  roles: RolesForEntityRow[];
  truncated: boolean;
}

export interface ListRolesForEntityOptions {
  limit?: number;
}

function policyAppliesToEntity(
  entityId: string,
  policyEntityId?: string,
  wildcardEntity?: boolean,
): boolean {
  if (wildcardEntity) {
    return true;
  }
  return policyEntityId === entityId;
}

export function listRolesForEntity(
  result: ProjectScanResult,
  entityId: string,
  options?: ListRolesForEntityOptions,
): ListRolesForEntityResult {
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
  const rows: RolesForEntityRow[] = [];

  for (const role of [...result.roles].filter((r) => r.roleKind === 'resource').sort((a, b) =>
    a.fqn.localeCompare(b.fqn),
  )) {
    const actions: string[] = [];
    let grantKind: EntityRoleGrantKind | undefined;
    const attributePolicies: EntityRoleAttributePolicyRow[] = [];

    for (const p of result.roleEntityPolicies.filter((x) => x.roleId === role.id)) {
      if (!policyAppliesToEntity(entityId, p.entityId, p.wildcardEntity)) {
        continue;
      }
      const kind: EntityRoleGrantKind = p.wildcardEntity ? 'wildcard' : 'explicit';
      grantKind = grantKind === 'wildcard' || kind === 'wildcard' ? 'wildcard' : 'explicit';
      for (const action of p.actions) {
        if (!actions.includes(action)) {
          actions.push(action);
        }
      }
    }

    for (const p of result.roleEntityAttributePolicies.filter((x) => x.roleId === role.id)) {
      if (!policyAppliesToEntity(entityId, p.entityId, p.wildcardEntity)) {
        continue;
      }
      const kind: EntityRoleGrantKind =
        p.wildcardEntity || p.wildcardAttributes ? 'wildcard' : 'explicit';
      grantKind = grantKind === 'wildcard' || kind === 'wildcard' ? 'wildcard' : 'explicit';
      attributePolicies.push({
        attributes: p.attributes,
        action: p.action,
        grantKind: kind,
        provenance: toProvenanceRef(p.provenance),
      });
    }

    if (!grantKind) {
      continue;
    }

    actions.sort((a, b) => a.localeCompare(b));
    attributePolicies.sort((a, b) => a.attributes.join(',').localeCompare(b.attributes.join(',')));

    rows.push({
      roleId: role.id,
      code: role.code ?? role.fqn.split('.').pop() ?? role.fqn,
      name: role.name,
      roleKind: role.roleKind,
      fqn: role.fqn,
      roleSource: toProvenanceRef(role.provenance),
      grantKind,
      actions,
      attributePolicies,
    });
  }

  const truncated = rows.length > limit;
  return {
    entityId,
    matchCount: rows.length,
    roles: rows.slice(0, limit),
    truncated,
  };
}