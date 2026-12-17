import type {
  MenuItemFact,
  RoleEntityAttributePolicyFact,
  RoleEntityPolicyFact,
  RoleJpqlRowLevelPolicyFact,
  RoleMenuPolicyFact,
  RolePredicateRowLevelPolicyFact,
  RoleFact,
  UnresolvedReference,
  ViewFact,
} from '../model/index.js';
import { JavaSymbolIndex } from './java-symbol-index.js';
import { packageFromFqn, resolveEntityRef } from './resolve-entity-ref.js';

export interface ResolveRolesInput {
  roles: RoleFact[];
  roleEntityPolicies: RoleEntityPolicyFact[];
  roleEntityAttributePolicies: RoleEntityAttributePolicyFact[];
  roleViewPolicies: import('../model/index.js').RoleViewPolicyFact[];
  roleMenuPolicies: RoleMenuPolicyFact[];
  roleJpqlPolicies: RoleJpqlRowLevelPolicyFact[];
  rolePredicatePolicies: RolePredicateRowLevelPolicyFact[];
}

export interface ResolveRolesResult extends ResolveRolesInput {
  unresolved: UnresolvedReference[];
}

function isWildcardToken(value: string): boolean {
  const t = value.trim();
  return t === '*';
}

export function resolveRoleModel(
  input: ResolveRolesInput,
  entities: import('../model/index.js').EntityFact[],
  views: ViewFact[],
  menuItems: MenuItemFact[],
): ResolveRolesResult {
  const index = new JavaSymbolIndex(entities);
  const unresolved: UnresolvedReference[] = [];
  const viewIds = buildViewIdSet(views);
  const menuByItemId = new Map<string, MenuItemFact>();
  for (const item of menuItems) {
    menuByItemId.set(item.itemId, item);
  }

  const roleEntityPolicies = input.roleEntityPolicies.map((p) => {
    const role = input.roles.find((r) => r.id === p.roleId);
    const ownerPackage = role ? packageFromFqn(role.fqn) : '';
    if (p.wildcardEntity) {
      return { ...p };
    }
    const resolved = resolveEntityRef(
      p.entityClassRef,
      p.entityNameRef,
      ownerPackage,
      index,
      unresolved,
      {
        file: p.provenance.file,
        line: p.provenance.line,
        fromPath: role?.javaFile,
        symbol: p.entityClassRef ?? p.entityNameRef ?? '',
        context: 'role-entity-policy',
      },
      { skipUnresolvedForEntityNameWildcard: true },
    );
    return { ...p, ...resolved };
  });

  const roleEntityAttributePolicies = input.roleEntityAttributePolicies.map((p) => {
    const role = input.roles.find((r) => r.id === p.roleId);
    const ownerPackage = role ? packageFromFqn(role.fqn) : '';
    let next = { ...p };
    if (!p.wildcardEntity) {
      const resolved = resolveEntityRef(
        p.entityClassRef,
        p.entityNameRef,
        ownerPackage,
        index,
        unresolved,
        {
          file: p.provenance.file,
          line: p.provenance.line,
          fromPath: role?.javaFile,
          symbol: p.entityClassRef ?? p.entityNameRef ?? '',
          context: 'role-entity-attribute-policy',
        },
        { skipUnresolvedForEntityNameWildcard: true },
      );
      next = { ...next, ...resolved };
    }
    return next;
  });

  const roleViewPolicies = input.roleViewPolicies.map((p) => {
    if (p.wildcardViews) {
      return { ...p, resolvedViewIds: [] as string[] };
    }
    const resolvedViewIds: string[] = [];
    for (const viewId of p.viewIds) {
      if (isWildcardToken(viewId)) {
        continue;
      }
      if (viewIds.has(viewId)) {
        resolvedViewIds.push(viewId);
      } else {
        unresolved.push({
          kind: 'broken-reference',
          message: `View id not found in workspace: ${viewId} (role-view-policy)`,
          symbol: viewId,
          fromPath: input.roles.find((r) => r.id === p.roleId)?.javaFile,
          provenance: p.provenance,
        });
      }
    }
    return { ...p, resolvedViewIds };
  });

  const roleMenuPolicies = input.roleMenuPolicies.map((p) => {
    if (p.wildcardMenus) {
      return { ...p, resolvedMenuItemIds: [] as string[] };
    }
    const resolvedMenuItemIds: string[] = [];
    for (const menuId of p.menuIds) {
      if (isWildcardToken(menuId)) {
        continue;
      }
      if (menuByItemId.has(menuId)) {
        resolvedMenuItemIds.push(menuId);
      } else {
        unresolved.push({
          kind: 'broken-reference',
          message: `Menu item id not found in workspace: ${menuId} (role-menu-policy)`,
          symbol: menuId,
          fromPath: input.roles.find((r) => r.id === p.roleId)?.javaFile,
          provenance: p.provenance,
        });
      }
    }
    return { ...p, resolvedMenuItemIds };
  });

  const roleJpqlPolicies = input.roleJpqlPolicies.map((p) => {
    const role = input.roles.find((r) => r.id === p.roleId);
    const ownerPackage = role ? packageFromFqn(role.fqn) : '';
    const resolved = resolveEntityRef(
      p.entityClassRef,
      undefined,
      ownerPackage,
      index,
      unresolved,
      {
        file: p.provenance.file,
        line: p.provenance.line,
        fromPath: role?.javaFile,
        symbol: p.entityClassRef ?? '',
        context: 'role-jpql-policy',
      },
    );
    return { ...p, ...resolved };
  });

  const rolePredicatePolicies = input.rolePredicatePolicies.map((p) => {
    const role = input.roles.find((r) => r.id === p.roleId);
    const ownerPackage = role ? packageFromFqn(role.fqn) : '';
    const resolved = resolveEntityRef(
      p.entityClassRef,
      undefined,
      ownerPackage,
      index,
      unresolved,
      {
        file: p.provenance.file,
        line: p.provenance.line,
        fromPath: role?.javaFile,
        symbol: p.entityClassRef ?? '',
        context: 'role-predicate-policy',
      },
    );
    return { ...p, ...resolved };
  });

  return {
    ...input,
    roleEntityPolicies,
    roleEntityAttributePolicies,
    roleViewPolicies,
    roleMenuPolicies,
    roleJpqlPolicies,
    rolePredicatePolicies,
    unresolved,
  };
}

function buildViewIdSet(views: ViewFact[]): Set<string> {
  const ids = new Set<string>();
  for (const view of views) {
    if (!view.viewId || view.viewId.startsWith('descriptor:')) {
      continue;
    }
    if (view.viewId.startsWith('controller:')) {
      continue;
    }
    ids.add(view.viewId);
  }
  return ids;
}