import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { EntityFact, ProjectScanResult, RoleFact, ViewFact } from '../model/index.js';
import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';
import {
  findNodesByName,
  firstChild,
  sliceSource,
} from '../scanner/java/cst-helpers.js';
import { interfaceTypeText } from '../scanner/java/java-types.js';
import type { CstNode } from 'java-parser';

export type RoleHeatGrantState = 'explicit' | 'inherited' | 'wildcard' | 'none' | 'unknown';

export type RoleHeatScopeFilter = 'ALL' | 'UI' | 'API';

export interface RoleHeatPolicyEvidence {
  file: string;
  line: number;
  viaRoleCode?: string;
}

export interface RoleHeatCrudGrant {
  state: RoleHeatGrantState;
  evidence?: RoleHeatPolicyEvidence;
}

export interface RoleHeatRowLevelRestriction {
  roleCode: string;
  kind: 'jpql' | 'predicate';
  file: string;
  line: number;
  viaRoleCode?: string;
}

export interface RoleHeatEntityRoleCell {
  create: RoleHeatCrudGrant;
  read: RoleHeatCrudGrant;
  update: RoleHeatCrudGrant;
  delete: RoleHeatCrudGrant;
  rowLevelRestrictions: RoleHeatRowLevelRestriction[];
  attributePoliciesCount: number;
}

export interface RoleHeatViewRoleCell {
  viewGrant: RoleHeatCrudGrant;
}

export interface RoleHeatMatrixRole {
  id: string;
  code: string;
  name?: string;
  kind: 'resource' | 'row-level';
  scope: 'UI' | 'API' | 'ALL' | 'unknown';
  parents: string[];
  source: { file: string; line: number };
}

export interface RoleHeatMatrixEntityRow {
  entityId: string;
  entityFqn: string;
  entityName?: string;
  cells: Record<string, RoleHeatEntityRoleCell>;
}

export interface RoleHeatMatrixViewRow {
  viewId: string;
  controllerFqn?: string;
  cells: Record<string, RoleHeatViewRoleCell>;
}

export interface RoleHeatMatrix {
  roles: RoleHeatMatrixRole[];
  entities: RoleHeatMatrixEntityRow[];
  views: RoleHeatMatrixViewRow[];
  disclaimer: string;
}

export interface BuildRoleHeatMatrixOptions {
  scope?: RoleHeatScopeFilter;
  includeWildcardRoles?: boolean;
  /** When true, roles and policy evidence under `.cursorignore` paths are omitted. */
  respectCursorIgnore?: boolean;
  /** Defaults to `model.workspaceRoot`; used for `.cursorignore` resolution. */
  workspaceRoot?: string;
}

const CRUD_ACTIONS = ['CREATE', 'READ', 'UPDATE', 'DELETE'] as const;

const DISCLAIMER =
  'Static role policy matrix from source declarations and inheritance. ' +
  'This is not effective runtime user permissions.';

function relPath(file: string): string {
  return normalizeWorkspaceRelativePath(file);
}

function prov(file: string, line: number): RoleHeatPolicyEvidence {
  return { file: relPath(file), line };
}

function emptyCrudGrant(): RoleHeatCrudGrant {
  return { state: 'none' };
}

function emptyEntityCell(): RoleHeatEntityRoleCell {
  return {
    create: emptyCrudGrant(),
    read: emptyCrudGrant(),
    update: emptyCrudGrant(),
    delete: emptyCrudGrant(),
    rowLevelRestrictions: [],
    attributePoliciesCount: 0,
  };
}

function roleCodeOf(role: RoleFact): string {
  return role.code ?? role.fqn.split('.').pop() ?? role.fqn;
}

function normalizeRoleScope(scope?: string): RoleHeatMatrixRole['scope'] {
  if (!scope?.trim()) {
    return 'ALL';
  }
  const u = scope.trim().toUpperCase();
  if (u === 'UI' || u === 'API' || u === 'ALL') {
    return u;
  }
  return 'unknown';
}

function rolePassesScopeFilter(role: RoleFact, filter?: RoleHeatScopeFilter): boolean {
  if (!filter || filter === 'ALL') {
    return true;
  }
  const scope = normalizeRoleScope(role.scope);
  if (scope === 'ALL' || scope === 'unknown') {
    return true;
  }
  return scope === filter;
}

function expandActions(actions: string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of actions) {
    const a = raw.trim().toUpperCase();
    if (!a) {
      continue;
    }
    if (a === 'ALL') {
      for (const c of CRUD_ACTIONS) {
        out.add(c);
      }
    } else {
      out.add(a);
    }
  }
  return out;
}

type EntityPolicyTarget = 'match' | 'wildcard' | 'unknown' | 'no';

function entityPolicyTarget(
  policy: {
    entityId?: string;
    entityFqn?: string;
    entityNameRef?: string;
    entityClassRef?: string;
    wildcardEntity?: boolean;
  },
  entity: EntityFact,
): EntityPolicyTarget {
  if (policy.wildcardEntity) {
    return 'wildcard';
  }
  if (policy.entityId && policy.entityId === entity.id) {
    return 'match';
  }
  if (policy.entityId) {
    return 'no';
  }
  if (policy.entityFqn && policy.entityFqn === entity.fqn) {
    return 'match';
  }
  if (policy.entityNameRef && entity.entityName && policy.entityNameRef === entity.entityName) {
    return 'match';
  }
  if (policy.entityClassRef && !policy.entityId) {
    const simple = entity.fqn.split('.').pop();
    const ref = policy.entityClassRef.replace(/\s+/g, '');
    if (ref === entity.fqn || (simple && ref.endsWith(`.${simple}`)) || ref === simple) {
      return 'unknown';
    }
  }
  return 'no';
}

function betterGrant(
  current: RoleHeatCrudGrant,
  next: RoleHeatCrudGrant,
): RoleHeatCrudGrant {
  const rank: Record<RoleHeatGrantState, number> = {
    explicit: 5,
    inherited: 4,
    wildcard: 3,
    unknown: 2,
    none: 0,
  };
  if (rank[next.state] > rank[current.state]) {
    return next;
  }
  return current;
}

function grantFromPolicy(
  target: EntityPolicyTarget,
  includeWildcard: boolean,
  kind: 'explicit' | 'inherited',
  file: string,
  line: number,
  viaRoleCode?: string,
): RoleHeatCrudGrant {
  if (target === 'wildcard') {
    if (!includeWildcard) {
      return emptyCrudGrant();
    }
    return {
      state: 'wildcard',
      evidence: { ...prov(file, line), viaRoleCode },
    };
  }
  if (target === 'unknown') {
    return {
      state: 'unknown',
      evidence: { ...prov(file, line), viaRoleCode },
    };
  }
  if (target === 'match') {
    return {
      state: kind,
      evidence: { ...prov(file, line), viaRoleCode },
    };
  }
  return emptyCrudGrant();
}

function extractExtendedInterfaces(cst: CstNode, source: string, ctx: ReturnType<typeof buildCompilationUnitContext>): string[] {
  const fqns: string[] = [];
  for (const ifaceDecl of findNodesByName(cst, 'interfaceDeclaration')) {
    const normal = firstChild<CstNode>(ifaceDecl, 'normalInterfaceDeclaration');
    if (!normal) {
      continue;
    }
    const extendsClause = firstChild<CstNode>(normal, 'interfaceExtends');
    if (!extendsClause) {
      continue;
    }
    const list = firstChild<CstNode>(extendsClause, 'interfaceTypeList');
    if (!list) {
      continue;
    }
    for (const iface of (list.children.interfaceType ?? []) as CstNode[]) {
      const text = interfaceTypeText(iface, source);
      const rawName = text.split('<')[0]!.trim();
      fqns.push(resolveJavaTypeName(rawName, ctx));
    }
  }
  for (const classDecl of findNodesByName(cst, 'classDeclaration')) {
    const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
    if (!normal) {
      continue;
    }
    const extendsClause = firstChild<CstNode>(normal, 'classExtends');
    if (!extendsClause) {
      continue;
    }
    const classType = firstChild<CstNode>(extendsClause, 'classType');
    if (!classType) {
      continue;
    }
    const text = sliceSource(classType, source).replace(/\s+/g, ' ').trim();
    const rawName = text.split('<')[0]!.trim();
    fqns.push(resolveJavaTypeName(rawName, ctx));
  }
  return fqns;
}

type PathIgnoreFn = (file: string) => boolean;

function pathIgnoreFn(workspaceRoot: string, respectCursorIgnore: boolean): PathIgnoreFn {
  if (!respectCursorIgnore) {
    return () => false;
  }
  const cursorRules = loadCursorIgnoreRules(workspaceRoot);
  return (file: string) => {
    if (!cursorRules) {
      return false;
    }
    return isPathIgnored(relPath(file), cursorRules);
  };
}

function buildRoleParentCodes(
  roles: RoleFact[],
  workspaceRoot: string,
  isIgnored: PathIgnoreFn,
): Map<string, string[]> {
  const roleByFqn = new Map(roles.map((r) => [r.fqn, r]));
  const parentsByRoleId = new Map<string, string[]>();

  for (const role of roles) {
    const fileRel = relPath(role.javaFile);
    if (isIgnored(fileRel)) {
      parentsByRoleId.set(role.id, []);
      continue;
    }
    const abs = path.join(workspaceRoot, fileRel);
    let source: string;
    try {
      source = readFileSync(abs, 'utf8');
    } catch {
      parentsByRoleId.set(role.id, []);
      continue;
    }
    const parsed = parseJavaSource(source, fileRel);
    if (!parsed.ok) {
      parentsByRoleId.set(role.id, []);
      continue;
    }
    const ctx = buildCompilationUnitContext(parsed.cst);
    const parentFqns = extractExtendedInterfaces(parsed.cst, source, ctx);
    const parentCodes: string[] = [];
    for (const parentFqn of parentFqns) {
      const parentRole = roleByFqn.get(parentFqn);
      if (
        !parentRole ||
        parentRole.roleKind !== role.roleKind ||
        isIgnored(parentRole.javaFile)
      ) {
        continue;
      }
      const code = roleCodeOf(parentRole);
      if (!parentCodes.includes(code)) {
        parentCodes.push(code);
      }
    }
    parentCodes.sort((a, b) => a.localeCompare(b));
    parentsByRoleId.set(role.id, parentCodes);
  }
  return parentsByRoleId;
}

function ancestorRoleIds(
  roleId: string,
  roles: RoleFact[],
  parentsByRoleId: Map<string, string[]>,
): { roleId: string; viaCode: string }[] {
  const roleByCode = new Map(roles.map((r) => [roleCodeOf(r), r]));
  const start = roles.find((r) => r.id === roleId);
  if (!start) {
    return [];
  }
  const visited = new Set<string>();
  const queue: { code: string; depth: number }[] = (parentsByRoleId.get(roleId) ?? []).map(
    (code) => ({ code, depth: 0 }),
  );
  const result: { roleId: string; viaCode: string }[] = [];

  while (queue.length > 0) {
    const { code } = queue.shift()!;
    const parent = roleByCode.get(code);
    if (!parent || visited.has(parent.id)) {
      continue;
    }
    visited.add(parent.id);
    result.push({ roleId: parent.id, viaCode: code });
    for (const grand of parentsByRoleId.get(parent.id) ?? []) {
      if (!visited.has(grand)) {
        queue.push({ code: grand, depth: 0 });
      }
    }
  }
  return result;
}

function logicalViewIds(views: ViewFact[]): string[] {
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
  return [...ids].sort((a, b) => a.localeCompare(b));
}

function viewPolicyTargetsView(
  policy: { wildcardViews?: boolean; viewIds: string[]; resolvedViewIds: string[] },
  viewId: string,
): 'match' | 'wildcard' | 'no' {
  if (policy.wildcardViews || policy.viewIds.some((id) => id.trim() === '*')) {
    return 'wildcard';
  }
  if (policy.viewIds.includes(viewId) || policy.resolvedViewIds.includes(viewId)) {
    return 'match';
  }
  return 'no';
}

export function buildRoleHeatMatrix(
  model: ProjectScanResult,
  options?: BuildRoleHeatMatrixOptions,
): RoleHeatMatrix {
  const includeWildcard = options?.includeWildcardRoles !== false;
  const scopeFilter = options?.scope;
  const workspaceRoot = options?.workspaceRoot ?? model.workspaceRoot;
  const respectCursorIgnore = options?.respectCursorIgnore === true;
  const isIgnored = pathIgnoreFn(workspaceRoot, respectCursorIgnore);

  const visibleRoles = model.roles.filter(
    (r) => !isIgnored(r.javaFile) && !isIgnored(r.provenance.file),
  );

  const parentsByRoleId = buildRoleParentCodes(visibleRoles, workspaceRoot, isIgnored);

  const matrixRoles: RoleHeatMatrixRole[] = visibleRoles
    .filter((r) => rolePassesScopeFilter(r, scopeFilter))
    .sort((a, b) => roleCodeOf(a).localeCompare(roleCodeOf(b)))
    .map((role) => ({
      id: role.id,
      code: roleCodeOf(role),
      name: role.name,
      kind: role.roleKind,
      scope: normalizeRoleScope(role.scope),
      parents: parentsByRoleId.get(role.id) ?? [],
      source: {
        file: relPath(role.provenance.file),
        line: role.provenance.line,
      },
    }));

  const roleIds = matrixRoles.map((r) => r.id);

  const entities = [...model.entities].sort((a, b) => a.fqn.localeCompare(b.fqn));

  const entityRows: RoleHeatMatrixEntityRow[] = entities.map((entity) => {
    const cells: Record<string, RoleHeatEntityRoleCell> = {};
    for (const roleId of roleIds) {
      const cell = emptyEntityCell();
      const role = visibleRoles.find((r) => r.id === roleId)!;

      const applyEntityPolicies = (
        ownerRoleId: string,
        grantKind: 'explicit' | 'inherited',
        viaCode?: string,
      ) => {
        for (const p of model.roleEntityPolicies.filter((x) => x.roleId === ownerRoleId)) {
          if (isIgnored(p.provenance.file)) {
            continue;
          }
          const target = entityPolicyTarget(p, entity);
          if (target === 'no') {
            continue;
          }
          const actions = expandActions(p.actions);
          for (const action of CRUD_ACTIONS) {
            if (!actions.has(action)) {
              continue;
            }
            const grant = grantFromPolicy(
              target,
              includeWildcard,
              grantKind,
              p.provenance.file,
              p.provenance.line,
              viaCode,
            );
            const key = action.toLowerCase() as 'create' | 'read' | 'update' | 'delete';
            cell[key] = betterGrant(cell[key], grant);
          }
        }
      };

      if (role.roleKind === 'resource') {
        applyEntityPolicies(roleId, 'explicit');
        for (const anc of ancestorRoleIds(roleId, visibleRoles, parentsByRoleId)) {
          applyEntityPolicies(anc.roleId, 'inherited', anc.viaCode);
        }
      }

      for (const p of model.roleEntityAttributePolicies.filter((x) => x.roleId === roleId)) {
        if (isIgnored(p.provenance.file)) {
          continue;
        }
        const target = entityPolicyTarget(p, entity);
        if (target === 'match' || target === 'wildcard' || target === 'unknown') {
          cell.attributePoliciesCount += 1;
        }
      }
      for (const anc of ancestorRoleIds(roleId, visibleRoles, parentsByRoleId)) {
        for (const p of model.roleEntityAttributePolicies.filter((x) => x.roleId === anc.roleId)) {
          if (isIgnored(p.provenance.file)) {
            continue;
          }
          const target = entityPolicyTarget(p, entity);
          if (target === 'match' || target === 'wildcard' || target === 'unknown') {
            cell.attributePoliciesCount += 1;
          }
        }
      }

      const collectRowLevel = (ownerRoleId: string, ownerCode: string, viaRoleCode?: string) => {
        for (const p of model.roleJpqlPolicies.filter((x) => x.roleId === ownerRoleId)) {
          if (isIgnored(p.provenance.file)) {
            continue;
          }
          const target = entityPolicyTarget(p, entity);
          if (target === 'no') {
            continue;
          }
          cell.rowLevelRestrictions.push({
            roleCode: ownerCode,
            kind: 'jpql',
            file: relPath(p.provenance.file),
            line: p.provenance.line,
            viaRoleCode,
          });
        }
        for (const p of model.rolePredicatePolicies.filter((x) => x.roleId === ownerRoleId)) {
          if (isIgnored(p.provenance.file)) {
            continue;
          }
          const target = entityPolicyTarget(p, entity);
          if (target === 'no') {
            continue;
          }
          cell.rowLevelRestrictions.push({
            roleCode: ownerCode,
            kind: 'predicate',
            file: relPath(p.provenance.file),
            line: p.provenance.line,
            viaRoleCode,
          });
        }
      };

      collectRowLevel(roleId, roleCodeOf(role));
      for (const anc of ancestorRoleIds(roleId, visibleRoles, parentsByRoleId)) {
        const parentRole = visibleRoles.find((r) => r.id === anc.roleId);
        if (!parentRole) {
          continue;
        }
        collectRowLevel(anc.roleId, roleCodeOf(parentRole), anc.viaCode);
      }

      cell.rowLevelRestrictions.sort(
        (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
      );

      cells[roleId] = cell;
    }
    return {
      entityId: entity.id,
      entityFqn: entity.fqn,
      entityName: entity.entityName,
      cells,
    };
  });

  const viewIds = logicalViewIds(model.views);
  const viewById = new Map(model.views.map((v) => [v.viewId, v]));

  const viewRows: RoleHeatMatrixViewRow[] = viewIds.map((viewId) => {
    const cells: Record<string, RoleHeatViewRoleCell> = {};
    const viewFact = viewById.get(viewId);
    for (const roleId of roleIds) {
      let viewGrant = emptyCrudGrant();

      const applyViewPolicies = (
        ownerRoleId: string,
        grantKind: 'explicit' | 'inherited',
        viaCode?: string,
      ) => {
        for (const p of model.roleViewPolicies.filter((x) => x.roleId === ownerRoleId)) {
          if (isIgnored(p.provenance.file)) {
            continue;
          }
          const target = viewPolicyTargetsView(p, viewId);
          if (target === 'no') {
            continue;
          }
          const next =
            target === 'wildcard'
              ? includeWildcard
                ? {
                    state: 'wildcard' as const,
                    evidence: {
                      ...prov(p.provenance.file, p.provenance.line),
                      viaRoleCode: viaCode,
                    },
                  }
                : emptyCrudGrant()
              : {
                  state: grantKind,
                  evidence: {
                    ...prov(p.provenance.file, p.provenance.line),
                    viaRoleCode: viaCode,
                  },
                };
          viewGrant = betterGrant(viewGrant, next);
        }
      };

      applyViewPolicies(roleId, 'explicit');
      for (const anc of ancestorRoleIds(roleId, visibleRoles, parentsByRoleId)) {
        applyViewPolicies(anc.roleId, 'inherited', anc.viaCode);
      }

      cells[roleId] = { viewGrant };
    }
    return {
      viewId,
      controllerFqn: viewFact?.controllerFqn,
      cells,
    };
  });

  return {
    roles: matrixRoles,
    entities: entityRows,
    views: viewRows,
    disclaimer: DISCLAIMER,
  };
}