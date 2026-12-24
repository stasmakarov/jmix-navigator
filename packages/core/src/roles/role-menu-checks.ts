import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { CstNode } from 'java-parser';

import type { ProjectScanResult, RoleFact, ViewFact } from '../model/index.js';
import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';
import {
  findNodesByName,
  firstChild,
  sliceSource,
} from '../scanner/java/cst-helpers.js';
import { collectAnnotations, hasAnnotation } from '../scanner/java/annotations.js';
import { interfaceTypeText } from '../scanner/java/java-types.js';

export type RoleMenuCheckKind = 'view-missing-role-policy' | 'view-missing-menu-item';

export type RoleMenuCheckStatus = 'violation' | 'unknown';

export interface RoleMenuCheckFinding {
  kind: RoleMenuCheckKind;
  status: RoleMenuCheckStatus;
  viewId: string;
  file: string;
  line: number;
  message: string;
  detail?: string;
}

export interface RunRoleMenuChecksOptions {
  respectCursorIgnore?: boolean;
  workspaceRoot?: string;
}

function relPath(file: string): string {
  return normalizeWorkspaceRelativePath(file);
}

function prov(view: ViewFact): { file: string; line: number } {
  const file = view.controllerFile ?? view.provenance.file;
  return { file: relPath(file), line: view.provenance.line };
}

function roleCodeOf(role: RoleFact): string {
  return role.code ?? role.fqn.split('.').pop() ?? role.fqn;
}

/** Normalize Jmix `SecurityScope.UI` / literal `UI` for resource-role filtering. */
function normalizedRoleScope(scope: string | undefined): string {
  const trimmed = (scope ?? '').trim();
  if (!trimmed) {
    return 'ALL';
  }
  const simple = trimmed.includes('.') ? (trimmed.split('.').pop() ?? trimmed) : trimmed;
  return simple.toUpperCase();
}

function resourceRoleGrantsUiAccess(role: RoleFact): boolean {
  if (role.roleKind !== 'resource') {
    return false;
  }
  const scope = normalizedRoleScope(role.scope);
  if (scope === 'API') {
    return false;
  }
  return scope === 'ALL' || scope === 'UI';
}

function viewPolicyTargetsView(
  policy: { wildcardViews?: boolean; viewIds: string[]; resolvedViewIds: string[] },
  viewId: string,
): boolean {
  if (policy.wildcardViews || policy.viewIds.some((id) => id.trim() === '*')) {
    return true;
  }
  return policy.viewIds.includes(viewId) || policy.resolvedViewIds.includes(viewId);
}

function extractExtendedInterfaces(
  cst: CstNode,
  source: string,
  ctx: ReturnType<typeof buildCompilationUnitContext>,
): string[] {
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
      if (!parentRole || parentRole.roleKind !== role.roleKind || isIgnored(parentRole.javaFile)) {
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
): string[] {
  const roleByCode = new Map(roles.map((r) => [roleCodeOf(r), r]));
  const start = roles.find((r) => r.id === roleId);
  if (!start) {
    return [];
  }
  const visited = new Set<string>();
  const queue = [...(parentsByRoleId.get(roleId) ?? [])];
  const result: string[] = [];
  while (queue.length > 0) {
    const code = queue.shift()!;
    const parent = roleByCode.get(code);
    if (!parent || visited.has(parent.id)) {
      continue;
    }
    visited.add(parent.id);
    result.push(parent.id);
    for (const grand of parentsByRoleId.get(parent.id) ?? []) {
      if (!visited.has(grand)) {
        queue.push(grand);
      }
    }
  }
  return result;
}

function viewHasResourceViewGrant(
  model: ProjectScanResult,
  viewId: string,
  role: RoleFact,
  parentsByRoleId: Map<string, string[]>,
  isIgnored: PathIgnoreFn,
): boolean {
  const roleIds = [role.id, ...ancestorRoleIds(role.id, model.roles, parentsByRoleId)];
  for (const roleId of roleIds) {
    for (const policy of model.roleViewPolicies.filter((p) => p.roleId === roleId)) {
      if (isIgnored(policy.provenance.file)) {
        continue;
      }
      if (viewPolicyTargetsView(policy, viewId)) {
        return true;
      }
    }
  }
  return false;
}

function loadViewControllerAnnotations(
  view: ViewFact,
  workspaceRoot: string,
): { anonymousAllowed: boolean; dialogMode: boolean; editedEntityContainer: boolean } {
  const file = view.controllerFile ?? view.provenance.file;
  const rel = relPath(file);
  try {
    const source = readFileSync(path.join(workspaceRoot, rel), 'utf8');
    const parsed = parseJavaSource(source, rel);
    if (!parsed.ok) {
      return { anonymousAllowed: false, dialogMode: false, editedEntityContainer: false };
    }
    for (const classDecl of findNodesByName(parsed.cst, 'classDeclaration')) {
      const modifiers = (classDecl.children.classModifier ?? []) as CstNode[];
      const anns = collectAnnotations(modifiers, source);
      return {
        anonymousAllowed: Boolean(hasAnnotation(anns, 'AnonymousAllowed')),
        dialogMode: Boolean(hasAnnotation(anns, 'DialogMode')),
        editedEntityContainer: Boolean(hasAnnotation(anns, 'EditedEntityContainer')),
      };
    }
  } catch {
    /* empty */
  }
  return { anonymousAllowed: false, dialogMode: false, editedEntityContainer: false };
}

function isSystemShellView(view: ViewFact): boolean {
  const id = view.viewId.toLowerCase();
  const className = (view.controllerClassName ?? '').toLowerCase();
  return (
    className === 'mainview' ||
    className === 'loginview' ||
    id.endsWith('.mainview') ||
    id.endsWith('.loginview') ||
    id === 'mainview' ||
    id === 'loginview'
  );
}

function isExcludedFromRolePolicyCheck(
  view: ViewFact,
  workspaceRoot: string,
): boolean {
  if (!view.controllerFqn || view.orphanDescriptor) {
    return true;
  }
  if (isSystemShellView(view)) {
    return true;
  }
  if (!view.route?.trim()) {
    return true;
  }
  if (view.viewId.startsWith('descriptor:') || view.viewId.startsWith('controller:')) {
    return true;
  }
  const ann = loadViewControllerAnnotations(view, workspaceRoot);
  return ann.anonymousAllowed;
}

function isDetailView(view: ViewFact, workspaceRoot: string): boolean {
  if (view.standardViewKind === 'detail') {
    return true;
  }
  const className = view.controllerClassName ?? '';
  if (className.endsWith('DetailView')) {
    return true;
  }
  const ann = loadViewControllerAnnotations(view, workspaceRoot);
  return ann.editedEntityContainer;
}

function isLookupView(view: ViewFact): boolean {
  const className = view.controllerClassName ?? '';
  if (className.endsWith('LookupView')) {
    return true;
  }
  return view.viewId.toLowerCase().endsWith('.lookup');
}

/** Routed list screens expected in main navigation (not lookup pickers). */
function isListViewForMenuCheck(view: ViewFact): boolean {
  if (isLookupView(view)) {
    return false;
  }
  if (view.standardViewKind === 'list') {
    return true;
  }
  const className = view.controllerClassName ?? '';
  if (className.endsWith('ListView')) {
    return true;
  }
  return view.viewId.toLowerCase().endsWith('.list');
}

function isExcludedFromMenuCheck(view: ViewFact, workspaceRoot: string): boolean {
  if (isSystemShellView(view)) {
    return true;
  }
  const hasRoute = Boolean(view.route?.trim());
  if (!hasRoute) {
    return true;
  }
  if (isDetailView(view, workspaceRoot)) {
    return true;
  }
  if (isLookupView(view)) {
    return true;
  }
  const ann = loadViewControllerAnnotations(view, workspaceRoot);
  if (ann.anonymousAllowed) {
    return true;
  }
  if (ann.dialogMode && !isListViewForMenuCheck(view)) {
    return true;
  }
  if (view.standardViewKind === 'read') {
    return true;
  }
  return false;
}

export function isLogicalNavigationView(view: ViewFact): boolean {
  if (!view.viewId || view.viewId.startsWith('descriptor:') || view.viewId.startsWith('controller:')) {
    return false;
  }
  return Boolean(view.controllerFqn);
}

function logicalNavViews(views: ViewFact[]): ViewFact[] {
  return views.filter(isLogicalNavigationView);
}

/** Same expectation used for `view-missing-menu-item` checks (exported for TableLens-lite). */
export function viewMenuEntryExpectation(
  view: ViewFact,
  model: ProjectScanResult,
  workspaceRoot: string,
  isIgnored: PathIgnoreFn,
): 'required' | 'excluded' | 'unknown' {
  return expectMenuEntry(view, model, workspaceRoot, isIgnored);
}

function menuItemFileIgnored(item: { provenance: { file: string } }, isIgnored: PathIgnoreFn): boolean {
  return isIgnored(item.provenance.file);
}

function menuViewIds(model: ProjectScanResult, isIgnored: PathIgnoreFn): Set<string> {
  const ids = new Set<string>();
  for (const item of model.menuItems) {
    if (item.menuItemKind !== 'item' || menuItemFileIgnored(item, isIgnored)) {
      continue;
    }
    const linked = item.resolvedViewId ?? item.viewId;
    if (linked) {
      ids.add(linked);
    }
  }
  return ids;
}

function projectUsesBeanMenuNavigation(
  model: ProjectScanResult,
  workspaceRoot: string,
  isIgnored: PathIgnoreFn,
): boolean {
  for (const mod of model.modules) {
    for (const menuRel of mod.discoveredFiles.menuXmlFiles) {
      const rel = relPath(menuRel);
      if (isIgnored(rel)) {
        continue;
      }
      try {
        const text = readFileSync(path.join(workspaceRoot, rel), 'utf8');
        if (/\bbean\s*=/.test(text)) {
          return true;
        }
      } catch {
        /* skip */
      }
    }
  }
  return false;
}

function menuReferencesUnresolvedExternalView(
  model: ProjectScanResult,
  isIgnored: PathIgnoreFn,
): boolean {
  const known = new Set(model.views.map((v) => v.viewId));
  for (const item of model.menuItems) {
    if (item.menuItemKind !== 'item' || menuItemFileIgnored(item, isIgnored)) {
      continue;
    }
    const target = item.viewId;
    if (target && !item.resolvedViewId && !known.has(target)) {
      return true;
    }
  }
  return false;
}

function expectMenuEntry(
  view: ViewFact,
  model: ProjectScanResult,
  workspaceRoot: string,
  isIgnored: PathIgnoreFn,
): 'required' | 'excluded' | 'unknown' {
  if (isExcludedFromMenuCheck(view, workspaceRoot)) {
    return 'excluded';
  }
  if (projectUsesBeanMenuNavigation(model, workspaceRoot, isIgnored)) {
    return 'unknown';
  }
  if (menuReferencesUnresolvedExternalView(model, isIgnored)) {
    return 'unknown';
  }
  return 'required';
}

export function runRoleMenuChecks(
  model: ProjectScanResult,
  options?: RunRoleMenuChecksOptions,
): RoleMenuCheckFinding[] {
  const respectCursorIgnore = options?.respectCursorIgnore !== false;
  const workspaceRoot = options?.workspaceRoot ?? model.workspaceRoot;
  const cursorRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : null;
  const isIgnored: PathIgnoreFn = (file: string) =>
    cursorRules ? isPathIgnored(relPath(file), cursorRules) : false;

  const visibleRoles = model.roles.filter(
    (r) => !isIgnored(r.javaFile) && resourceRoleGrantsUiAccess(r),
  );
  const parentsByRoleId = buildRoleParentCodes(model.roles, workspaceRoot, isIgnored);
  const menuViews = menuViewIds(model, isIgnored);
  const findings: RoleMenuCheckFinding[] = [];

  for (const view of logicalNavViews(model.views)) {
    const location = prov(view);
    if (isIgnored(location.file)) {
      continue;
    }

    if (!isExcludedFromRolePolicyCheck(view, workspaceRoot)) {
      const hasGrant = visibleRoles.some((role) =>
        viewHasResourceViewGrant(model, view.viewId, role, parentsByRoleId, isIgnored),
      );
      if (!hasGrant) {
        findings.push({
          kind: 'view-missing-role-policy',
          status: 'violation',
          viewId: view.viewId,
          file: location.file,
          line: location.line,
          message: `No UI resource role ViewPolicy grant found for view "${view.viewId}"`,
        });
      }
    }

    const menuExpectation = expectMenuEntry(view, model, workspaceRoot, isIgnored);
    if (menuExpectation === 'required' && !menuViews.has(view.viewId)) {
      findings.push({
        kind: 'view-missing-menu-item',
        status: 'violation',
        viewId: view.viewId,
        file: location.file,
        line: location.line,
        message: `No menu.xml item references view "${view.viewId}"`,
      });
    } else if (menuExpectation === 'unknown' && !menuViews.has(view.viewId)) {
      findings.push({
        kind: 'view-missing-menu-item',
        status: 'unknown',
        viewId: view.viewId,
        file: location.file,
        line: location.line,
        message: `Menu reachability for view "${view.viewId}" is unknown (bean navigation or external menu merge)`,
      });
    }
  }

  findings.sort(
    (a, b) =>
      a.kind.localeCompare(b.kind) ||
      a.viewId.localeCompare(b.viewId) ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  );
  return findings;
}