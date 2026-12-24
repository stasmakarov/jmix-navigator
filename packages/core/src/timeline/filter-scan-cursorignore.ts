import type { CursorIgnoreRules } from '../context/cursorignore.js';
import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import type { ProjectScanResult } from '../model/index.js';

function ignored(file: string | undefined, rules: CursorIgnoreRules | undefined): boolean {
  if (!file || !rules) {
    return false;
  }
  return isPathIgnored(file.replace(/\\/g, '/'), rules);
}

function filterByFile<T>(
  items: T[],
  pickFile: (item: T) => string | undefined,
  rules: CursorIgnoreRules | undefined,
): T[] {
  if (!rules) {
    return items;
  }
  return items.filter((item) => !ignored(pickFile(item), rules));
}

export function loadProjectCursorIgnoreRules(workspaceRoot: string): CursorIgnoreRules | undefined {
  return loadCursorIgnoreRules(workspaceRoot);
}

/** Drops scan facts whose primary source paths match `.cursorignore` (for semantic diff). */
export function filterScanResultForCursorIgnore(
  scan: ProjectScanResult,
  rules: CursorIgnoreRules | undefined,
): ProjectScanResult {
  if (!rules) {
    return scan;
  }

  const entities = filterByFile(scan.entities, (e) => e.javaFile, rules);
  const entityIds = new Set(entities.map((e) => e.id));

  return {
    ...scan,
    entities,
    attributes: scan.attributes.filter((a) => entityIds.has(a.entityId) && !ignored(a.provenance.file, rules)),
    relations: scan.relations.filter((r) => entityIds.has(r.entityId) && !ignored(r.provenance.file, rules)),
    views: filterByFile(scan.views, (v) => v.controllerFile ?? v.descriptorFile ?? v.provenance.file, rules),
    viewDataContainers: scan.viewDataContainers.filter(
      (c) => !ignored(c.descriptorFile, rules) && !ignored(c.provenance.file, rules),
    ),
    roles: filterByFile(scan.roles, (r) => r.javaFile, rules),
    roleEntityPolicies: filterByFile(scan.roleEntityPolicies, (p) => p.provenance.file, rules),
    roleEntityAttributePolicies: filterByFile(
      scan.roleEntityAttributePolicies,
      (p) => p.provenance.file,
      rules,
    ),
    roleViewPolicies: filterByFile(scan.roleViewPolicies, (p) => p.provenance.file, rules),
    roleMenuPolicies: filterByFile(scan.roleMenuPolicies, (p) => p.provenance.file, rules),
    roleSpecificPolicies: filterByFile(scan.roleSpecificPolicies, (p) => p.provenance.file, rules),
    roleJpqlPolicies: filterByFile(scan.roleJpqlPolicies, (p) => p.provenance.file, rules),
    rolePredicatePolicies: filterByFile(scan.rolePredicatePolicies, (p) => p.provenance.file, rules),
    liquibaseChangelogs: filterByFile(scan.liquibaseChangelogs, (c) => c.file, rules),
    liquibaseChangesets: filterByFile(scan.liquibaseChangesets, (c) => c.file, rules),
    liquibaseOperations: scan.liquibaseOperations.filter(
      (o) => !ignored(o.provenance.file, rules),
    ),
    menus: filterByFile(scan.menus, (m) => m.file, rules),
    menuItems: filterByFile(scan.menuItems, (m) => m.provenance.file, rules),
    beans: filterByFile(scan.beans, (b) => b.provenance.file, rules),
    messageBundles: filterByFile(scan.messageBundles, (b) => b.file, rules),
    messageEntries: filterByFile(scan.messageEntries, (e) => e.file, rules),
  };
}