import {
  entityMessageKeys,
  viewMessageKeys,
} from '../resolver/message-index.js';
import {
  type DiagnosticFinding,
  type EntityFact,
  type LiquibaseOperationFact,
  type MenuItemFact,
  type MessageEntryFact,
  type ProjectScanResult,
  type RoleFact,
  type ViewFact,
} from '../model/index.js';

import type { ProjectIndexes } from '../indexes/project-indexes.js';

export interface FeatureBindings {
  viewsByEntityId: Map<string, Set<string>>;
  sharedViewIds: Set<string>;
  rolesByEntityId: Map<string, Set<string>>;
  sharedRoleIds: Set<string>;
  liquibaseOpIdsByEntityId: Map<string, Set<string>>;
  sharedLiquibaseOpIds: Set<string>;
  messageEntryIdsByEntityId: Map<string, Set<string>>;
  sharedMessageEntryIds: Set<string>;
  menuItemIdsByEntityId: Map<string, Set<string>>;
  sharedMenuItemIds: Set<string>;
  diagnosticsByEntityId: Map<string, Set<string>>;
  sharedDiagnosticIds: Set<string>;
}

function addToMapSet(map: Map<string, Set<string>>, key: string, value: string): void {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
}

function viewsForEntity(indexes: ProjectIndexes, entityId: string): ViewFact[] {
  return indexes.viewsByEntityId.get(entityId) ?? [];
}

function entitiesForView(
  indexes: ProjectIndexes,
  viewId: string,
): string[] {
  const out: string[] = [];
  for (const [entityId, views] of indexes.viewsByEntityId) {
    if (views.some((v) => v.id === viewId)) {
      out.push(entityId);
    }
  }
  return out;
}

function bindRoleToEntities(
  roleId: string,
  entityIds: Iterable<string>,
  rolesByEntityId: Map<string, Set<string>>,
): boolean {
  let bound = false;
  for (const entityId of entityIds) {
    addToMapSet(rolesByEntityId, entityId, roleId);
    bound = true;
  }
  return bound;
}

export function buildFeatureBindings(
  result: ProjectScanResult,
  indexes: ProjectIndexes,
): FeatureBindings {
  const viewsByEntityId = new Map<string, Set<string>>();
  for (const [entityId, views] of indexes.viewsByEntityId) {
    viewsByEntityId.set(entityId, new Set(views.map((v) => v.id)));
  }

  const allViewIds = new Set(result.views.map((v) => v.id));
  const boundViewIds = new Set<string>();
  for (const set of viewsByEntityId.values()) {
    for (const id of set) {
      boundViewIds.add(id);
    }
  }
  const sharedViewIds = new Set([...allViewIds].filter((id) => !boundViewIds.has(id)));

  const rolesByEntityId = new Map<string, Set<string>>();
  const roleBoundSomewhere = new Set<string>();

  for (const policy of result.roleEntityPolicies) {
    // Intentional: wildcard `*` roles (e.g. system-full-access) stay hidden in the
    // Feature tree and entity card so they do not clutter every entity. MCP
    // `roles_for_entity` still returns them.
    if (policy.wildcardEntity || !policy.entityId) {
      continue;
    }
    bindRoleToEntities(policy.roleId, [policy.entityId], rolesByEntityId);
    roleBoundSomewhere.add(policy.roleId);
  }
  for (const policy of result.roleEntityAttributePolicies) {
    if (policy.wildcardEntity || !policy.entityId) {
      continue;
    }
    bindRoleToEntities(policy.roleId, [policy.entityId], rolesByEntityId);
    roleBoundSomewhere.add(policy.roleId);
  }
  for (const policy of result.roleJpqlPolicies) {
    if (!policy.entityId) {
      continue;
    }
    bindRoleToEntities(policy.roleId, [policy.entityId], rolesByEntityId);
    roleBoundSomewhere.add(policy.roleId);
  }
  for (const policy of result.rolePredicatePolicies) {
    if (!policy.entityId) {
      continue;
    }
    bindRoleToEntities(policy.roleId, [policy.entityId], rolesByEntityId);
    roleBoundSomewhere.add(policy.roleId);
  }

  const viewByLogicalId = new Map(result.views.map((v) => [v.viewId, v]));

  for (const policy of result.roleViewPolicies) {
    if (policy.wildcardViews) {
      continue;
    }
    const entityIds = new Set<string>();
    for (const vid of policy.resolvedViewIds.length > 0 ? policy.resolvedViewIds : policy.viewIds) {
      const view = viewByLogicalId.get(vid);
      if (!view) {
        continue;
      }
      for (const eid of entitiesForView(indexes, view.id)) {
        entityIds.add(eid);
      }
    }
    if (entityIds.size > 0) {
      bindRoleToEntities(policy.roleId, entityIds, rolesByEntityId);
      roleBoundSomewhere.add(policy.roleId);
    }
  }

  const menuByItemId = new Map(result.menuItems.map((m) => [m.itemId, m]));
  for (const policy of result.roleMenuPolicies) {
    const entityIds = new Set<string>();
    for (const menuId of policy.resolvedMenuItemIds.length > 0
      ? policy.resolvedMenuItemIds
      : policy.menuIds) {
      const item = menuByItemId.get(menuId);
      if (!item?.resolvedViewId) {
        continue;
      }
      const view = viewByLogicalId.get(item.resolvedViewId);
      if (!view) {
        continue;
      }
      for (const eid of entitiesForView(indexes, view.id)) {
        entityIds.add(eid);
      }
    }
    if (entityIds.size > 0) {
      bindRoleToEntities(policy.roleId, entityIds, rolesByEntityId);
      roleBoundSomewhere.add(policy.roleId);
    }
  }

  const sharedRoleIds = new Set(
    result.roles.filter((r) => !roleBoundSomewhere.has(r.id)).map((r) => r.id),
  );

  const liquibaseOpIdsByEntityId = new Map<string, Set<string>>();
  const sharedLiquibaseOpIds = new Set<string>();
  for (const op of result.liquibaseOperations) {
    if (op.entityId) {
      addToMapSet(liquibaseOpIdsByEntityId, op.entityId, op.id);
    } else {
      sharedLiquibaseOpIds.add(op.id);
    }
  }

  const messageEntryIdsByEntityId = new Map<string, Set<string>>();
  const assignedMessageIds = new Set<string>();

  for (const entity of result.entities) {
    const keys = new Set<string>();
    for (const entry of entityMessageKeys(result.messageEntries, entity)) {
      keys.add(entry.id);
      assignedMessageIds.add(entry.id);
    }
    for (const view of viewsForEntity(indexes, entity.id)) {
      for (const entry of viewMessageKeys(result.messageEntries, view)) {
        keys.add(entry.id);
        assignedMessageIds.add(entry.id);
      }
    }
    if (keys.size > 0) {
      messageEntryIdsByEntityId.set(entity.id, keys);
    }
  }

  const sharedMessageEntryIds = new Set(
    result.messageEntries.filter((e) => !assignedMessageIds.has(e.id)).map((e) => e.id),
  );

  const menuItemIdsByEntityId = new Map<string, Set<string>>();
  const boundMenuItems = new Set<string>();
  for (const item of result.menuItems) {
    if (item.menuItemKind === 'separator' || !item.resolvedViewId) {
      continue;
    }
    const view = viewByLogicalId.get(item.resolvedViewId);
    if (!view) {
      continue;
    }
    for (const eid of entitiesForView(indexes, view.id)) {
      addToMapSet(menuItemIdsByEntityId, eid, item.id);
      boundMenuItems.add(item.id);
    }
  }
  const sharedMenuItemIds = new Set(
    result.menuItems.filter((i) => !boundMenuItems.has(i.id)).map((i) => i.id),
  );

  const diagnosticsByEntityId = new Map<string, Set<string>>();
  const sharedDiagnosticIds = new Set<string>();
  for (const finding of result.diagnostics) {
    if (finding.entityId) {
      addToMapSet(diagnosticsByEntityId, finding.entityId, finding.id);
    } else {
      sharedDiagnosticIds.add(finding.id);
    }
  }

  return {
    viewsByEntityId,
    sharedViewIds,
    rolesByEntityId,
    sharedRoleIds,
    liquibaseOpIdsByEntityId,
    sharedLiquibaseOpIds,
    messageEntryIdsByEntityId,
    sharedMessageEntryIds,
    menuItemIdsByEntityId,
    sharedMenuItemIds,
    diagnosticsByEntityId,
    sharedDiagnosticIds,
  };
}

/** Collect fact ids for lossless tests. */
export function collectCoverageIds(result: ProjectScanResult): {
  viewIds: Set<string>;
  roleIds: Set<string>;
  liquibaseOpIds: Set<string>;
  menuItemIds: Set<string>;
  diagnosticIds: Set<string>;
} {
  return {
    viewIds: new Set(result.views.map((v) => v.id)),
    roleIds: new Set(result.roles.map((r) => r.id)),
    liquibaseOpIds: new Set(result.liquibaseOperations.map((o) => o.id)),
    menuItemIds: new Set(result.menuItems.map((m) => m.id)),
    diagnosticIds: new Set(result.diagnostics.map((d) => d.id)),
  };
}

export function unionEntitySliceIds(
  bindings: FeatureBindings,
  kind: 'views' | 'roles' | 'liquibase' | 'messages' | 'menu' | 'diagnostics',
): Set<string> {
  const out = new Set<string>();
  const mapKey = {
    views: 'viewsByEntityId',
    roles: 'rolesByEntityId',
    liquibase: 'liquibaseOpIdsByEntityId',
    messages: 'messageEntryIdsByEntityId',
    menu: 'menuItemIdsByEntityId',
    diagnostics: 'diagnosticsByEntityId',
  }[kind] as keyof FeatureBindings;

  const map = bindings[mapKey];
  if (map instanceof Map) {
    for (const set of map.values()) {
      for (const id of set) {
        out.add(id);
      }
    }
  }
  return out;
}

export type { EntityFact, RoleFact, ViewFact, MenuItemFact, MessageEntryFact, LiquibaseOperationFact, DiagnosticFinding };