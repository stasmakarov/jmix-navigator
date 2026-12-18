import type { CstNode } from 'java-parser';

import type {
  RoleEntityAttributePolicyFact,
  RoleEntityPolicyFact,
  RoleFact,
  RoleJpqlRowLevelPolicyFact,
  RoleMenuPolicyFact,
  RolePredicateRowLevelPolicyFact,
  RoleSpecificPolicyFact,
  RoleViewPolicyFact,
  ScanGap,
} from '../../model/index.js';
import { roleNodeId, rolePolicyNodeId } from '../../model/index.js';
import {
  annotationMemberStrings,
  annotationsBySimpleName,
  hasWildcardInList,
  isWildcardRef,
} from './annotation-values.js';
import { collectAnnotations, hasAnnotation, type ParsedAnnotation } from './annotations.js';
import {
  childTokens,
  firstChild,
  provenanceFromNode,
} from './cst-helpers.js';
import type { JavaCompilationUnitContext } from './imports.js';
import { collectOwnerStringConstants, resolveRoleCodeMembers } from './role-code-resolve.js';

export interface ExtractedRoleFacts {
  roles: RoleFact[];
  roleEntityPolicies: RoleEntityPolicyFact[];
  roleEntityAttributePolicies: RoleEntityAttributePolicyFact[];
  roleViewPolicies: RoleViewPolicyFact[];
  roleMenuPolicies: RoleMenuPolicyFact[];
  roleSpecificPolicies: RoleSpecificPolicyFact[];
  roleJpqlPolicies: RoleJpqlRowLevelPolicyFact[];
  rolePredicatePolicies: RolePredicateRowLevelPolicyFact[];
  gaps: ScanGap[];
}

type PolicyCounters = Record<string, number>;

export function extractRolesFromCompilationUnit(
  cst: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  javaFile: string,
): ExtractedRoleFacts {
  const out = emptyRoleFacts();
  const ordinary = firstChild<CstNode>(cst, 'ordinaryCompilationUnit');
  const typeDecl = ordinary
    ? firstChild<CstNode>(ordinary, 'typeDeclaration')
    : firstChild<CstNode>(cst, 'typeDeclaration');
  if (!typeDecl) {
    return out;
  }
  for (const classDecl of (typeDecl.children.classDeclaration ?? []) as CstNode[]) {
    mergeRoleFacts(out, extractRoleFromClassDeclaration(classDecl, source, ctx, moduleId, javaFile));
  }
  for (const ifaceDecl of (typeDecl.children.interfaceDeclaration ?? []) as CstNode[]) {
    mergeRoleFacts(out, extractRoleFromInterfaceDeclaration(ifaceDecl, source, ctx, moduleId, javaFile));
  }
  return out;
}

function emptyRoleFacts(): ExtractedRoleFacts {
  return {
    roles: [],
    roleEntityPolicies: [],
    roleEntityAttributePolicies: [],
    roleViewPolicies: [],
    roleMenuPolicies: [],
    roleSpecificPolicies: [],
    roleJpqlPolicies: [],
    rolePredicatePolicies: [],
    gaps: [],
  };
}

function mergeRoleFacts(target: ExtractedRoleFacts, next: ExtractedRoleFacts): void {
  target.roles.push(...next.roles);
  target.roleEntityPolicies.push(...next.roleEntityPolicies);
  target.roleEntityAttributePolicies.push(...next.roleEntityAttributePolicies);
  target.roleViewPolicies.push(...next.roleViewPolicies);
  target.roleMenuPolicies.push(...next.roleMenuPolicies);
  target.roleSpecificPolicies.push(...next.roleSpecificPolicies);
  target.roleJpqlPolicies.push(...next.roleJpqlPolicies);
  target.rolePredicatePolicies.push(...next.rolePredicatePolicies);
  target.gaps.push(...next.gaps);
}

function extractRoleFromClassDeclaration(
  classDecl: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  javaFile: string,
): ExtractedRoleFacts {
  const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
  if (!normal) {
    return emptyRoleFacts();
  }
  const typeModifiers = (classDecl.children.classModifier ?? []) as CstNode[];
  const typeAnnotations = collectAnnotations(typeModifiers, source);
  const roleKind = detectRoleKind(typeAnnotations);
  if (!roleKind) {
    return emptyRoleFacts();
  }
  const typeId = firstChild<CstNode>(normal, 'typeIdentifier');
  const className = childTokens(typeId, 'Identifier')[0]?.image;
  if (!className) {
    return emptyRoleFacts();
  }
  const fqn = ctx.packageName.length > 0 ? `${ctx.packageName}.${className}` : className;
  const idTok = childTokens(typeId, 'Identifier')[0];
  const provenance = idTok
    ? provenanceFromNode(idTok, javaFile)
    : provenanceFromNode(classDecl, javaFile);
  const resourceAnn = hasAnnotation(typeAnnotations, 'ResourceRole');
  const rowAnn = hasAnnotation(typeAnnotations, 'RowLevelRole');
  const meta = resourceAnn ?? rowAnn;
  const constants = collectOwnerStringConstants(normal, source);
  const role = buildRoleFact(
    roleKind,
    fqn,
    className,
    moduleId,
    javaFile,
    provenance,
    meta,
    constants,
  );
  const out = emptyRoleFacts();
  out.roles.push(role);

  const counters: PolicyCounters = {};
  extractPoliciesFromAnnotations(typeAnnotations, role, source, out, counters);

  const body = firstChild<CstNode>(normal, 'classBody');
  if (body) {
    for (const bodyDecl of (body.children.classBodyDeclaration ?? []) as CstNode[]) {
      const method = firstChild<CstNode>(bodyDecl, 'methodDeclaration');
      if (!method) {
        continue;
      }
      const methodMods = (method.children.methodModifier ?? []) as CstNode[];
      const methodAnns = collectAnnotations(methodMods, source);
      extractPoliciesFromAnnotations(methodAnns, role, source, out, counters);
    }
  }
  return out;
}

function extractRoleFromInterfaceDeclaration(
  ifaceDecl: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  javaFile: string,
): ExtractedRoleFacts {
  const normal = firstChild<CstNode>(ifaceDecl, 'normalInterfaceDeclaration');
  if (!normal) {
    return emptyRoleFacts();
  }
  const typeModifiers = (ifaceDecl.children.interfaceModifier ?? []) as CstNode[];
  const typeAnnotations = collectAnnotations(typeModifiers, source);
  const roleKind = detectRoleKind(typeAnnotations);
  if (!roleKind) {
    return emptyRoleFacts();
  }
  const typeId = firstChild<CstNode>(normal, 'typeIdentifier');
  const className = childTokens(typeId, 'Identifier')[0]?.image;
  if (!className) {
    return emptyRoleFacts();
  }
  const fqn = ctx.packageName.length > 0 ? `${ctx.packageName}.${className}` : className;
  const idTok = childTokens(typeId, 'Identifier')[0];
  const provenance = idTok
    ? provenanceFromNode(idTok, javaFile)
    : provenanceFromNode(ifaceDecl, javaFile);
  const resourceAnn = hasAnnotation(typeAnnotations, 'ResourceRole');
  const rowAnn = hasAnnotation(typeAnnotations, 'RowLevelRole');
  const meta = resourceAnn ?? rowAnn;
  const constants = collectOwnerStringConstants(normal, source);
  const role = buildRoleFact(
    roleKind,
    fqn,
    className,
    moduleId,
    javaFile,
    provenance,
    meta,
    constants,
  );
  const out = emptyRoleFacts();
  out.roles.push(role);

  const counters: PolicyCounters = {};
  extractPoliciesFromAnnotations(typeAnnotations, role, source, out, counters);

  const body = firstChild<CstNode>(normal, 'interfaceBody');
  if (body) {
    for (const member of (body.children.interfaceMemberDeclaration ?? []) as CstNode[]) {
      const ifaceMethod = firstChild<CstNode>(member, 'interfaceMethodDeclaration');
      if (!ifaceMethod) {
        continue;
      }
      const methodMods = (ifaceMethod.children.interfaceMethodModifier ?? []) as CstNode[];
      const methodAnns = collectAnnotations(methodMods, source);
      const header = firstChild<CstNode>(ifaceMethod, 'methodHeader');
      const methodName =
        childTokens(firstChild<CstNode>(header, 'methodDeclarator'), 'Identifier')[0]?.image;
      extractPoliciesFromAnnotations(methodAnns, role, source, out, counters, methodName);
    }
  }
  return out;
}

function detectRoleKind(annotations: ParsedAnnotation[]): 'resource' | 'row-level' | undefined {
  if (hasAnnotation(annotations, 'ResourceRole')) {
    return 'resource';
  }
  if (hasAnnotation(annotations, 'RowLevelRole')) {
    return 'row-level';
  }
  return undefined;
}

function buildRoleFact(
  roleKind: 'resource' | 'row-level',
  fqn: string,
  ownerSimpleName: string,
  moduleId: string,
  javaFile: string,
  provenance: RoleFact['provenance'],
  meta: ParsedAnnotation | undefined,
  constants: Map<string, string>,
): RoleFact {
  const rawCode = meta?.members.get('code') ?? meta?.members.get('value');
  const resolved = resolveRoleCodeMembers(rawCode, ownerSimpleName, constants);
  return {
    id: roleNodeId(fqn),
    roleKind,
    code: resolved.code,
    codeExpression: resolved.codeExpression,
    name: meta?.members.get('name'),
    scope: meta?.members.get('scope'),
    fqn,
    moduleId,
    javaFile,
    provenance,
  };
}

function nextPolicyIndex(counters: PolicyCounters, kind: string): number {
  const next = counters[kind] ?? 0;
  counters[kind] = next + 1;
  return next;
}

function extractPoliciesFromAnnotations(
  annotations: ParsedAnnotation[],
  role: RoleFact,
  source: string,
  out: ExtractedRoleFacts,
  counters: PolicyCounters,
  predicateMethod?: string,
): void {
  for (const ann of annotationsBySimpleName(annotations, 'EntityPolicy')) {
    const provenance = provenanceFromNode(ann.node, role.javaFile);
    const entityClassRef = ann.classLiteralMembers.get('entityClass');
    const entityNameRef =
      ann.members.get('entityName') ?? ann.members.get('value');
    const actions = annotationMemberStrings(ann, 'actions', source);
    const idx = nextPolicyIndex(counters, 'entity');
    out.roleEntityPolicies.push({
      id: rolePolicyNodeId(role.fqn, 'entity', idx),
      roleId: role.id,
      entityClassRef: entityClassRef?.trim(),
      entityNameRef: entityNameRef?.trim(),
      actions,
      wildcardEntity: isWildcardRef(entityNameRef) || isWildcardRef(entityClassRef),
      provenance,
    });
  }

  for (const ann of annotationsBySimpleName(annotations, 'EntityAttributePolicy')) {
    const provenance = provenanceFromNode(ann.node, role.javaFile);
    const entityClassRef = ann.classLiteralMembers.get('entityClass');
    const entityNameRef = ann.members.get('entityName');
    const attributes = annotationMemberStrings(ann, 'attributes', source);
    const action = ann.members.get('action');
    const idx = nextPolicyIndex(counters, 'entity-attr');
    out.roleEntityAttributePolicies.push({
      id: rolePolicyNodeId(role.fqn, 'entity-attr', idx),
      roleId: role.id,
      entityClassRef: entityClassRef?.trim(),
      entityNameRef: entityNameRef?.trim(),
      attributes,
      action: action?.trim(),
      wildcardAttributes: hasWildcardInList(attributes),
      wildcardEntity: isWildcardRef(entityNameRef),
      provenance,
    });
  }

  for (const ann of annotationsBySimpleName(annotations, 'ViewPolicy')) {
    const provenance = provenanceFromNode(ann.node, role.javaFile);
    const viewIds = annotationMemberStrings(ann, 'viewIds', source);
    const idx = nextPolicyIndex(counters, 'view');
    out.roleViewPolicies.push({
      id: rolePolicyNodeId(role.fqn, 'view', idx),
      roleId: role.id,
      viewIds,
      resolvedViewIds: [],
      wildcardViews: hasWildcardInList(viewIds),
      provenance,
    });
  }

  for (const ann of annotationsBySimpleName(annotations, 'MenuPolicy')) {
    const provenance = provenanceFromNode(ann.node, role.javaFile);
    const menuIds = annotationMemberStrings(ann, 'menuIds', source);
    const idx = nextPolicyIndex(counters, 'menu');
    out.roleMenuPolicies.push({
      id: rolePolicyNodeId(role.fqn, 'menu', idx),
      roleId: role.id,
      menuIds,
      resolvedMenuItemIds: [],
      wildcardMenus: hasWildcardInList(menuIds),
      provenance,
    });
  }

  for (const ann of annotationsBySimpleName(annotations, 'SpecificPolicy')) {
    const provenance = provenanceFromNode(ann.node, role.javaFile);
    const resources = annotationMemberStrings(ann, 'resources', source);
    const idx = nextPolicyIndex(counters, 'specific');
    out.roleSpecificPolicies.push({
      id: rolePolicyNodeId(role.fqn, 'specific', idx),
      roleId: role.id,
      resources,
      provenance,
    });
  }

  for (const ann of annotationsBySimpleName(annotations, 'JpqlRowLevelPolicy')) {
    const provenance = provenanceFromNode(ann.node, role.javaFile);
    const entityClassRef = ann.classLiteralMembers.get('entityClass');
    const idx = nextPolicyIndex(counters, 'jpql');
    out.roleJpqlPolicies.push({
      id: rolePolicyNodeId(role.fqn, 'jpql', idx),
      roleId: role.id,
      entityClassRef: entityClassRef?.trim(),
      whereClause: ann.members.get('where'),
      joinClause: ann.members.get('join'),
      provenance,
    });
  }

  for (const ann of annotationsBySimpleName(annotations, 'PredicateRowLevelPolicy')) {
    const provenance = provenanceFromNode(ann.node, role.javaFile);
    const entityClassRef = ann.classLiteralMembers.get('entityClass');
    const actions = annotationMemberStrings(ann, 'actions', source);
    const idx = nextPolicyIndex(counters, 'predicate');
    out.rolePredicatePolicies.push({
      id: rolePolicyNodeId(role.fqn, 'predicate', idx),
      roleId: role.id,
      entityClassRef: entityClassRef?.trim(),
      actions,
      predicateMethod,
      provenance,
    });
  }
}