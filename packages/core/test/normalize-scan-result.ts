import type { ProjectScanResult } from '../src/model/index.js';

function sortBy<T>(items: T[], key: (item: T) => string): T[] {
  return [...items].sort((a, b) => key(a).localeCompare(key(b)));
}

/** Stable ordering for deep equality between cold scan and incremental updates. */
export function normalizeScanResult(result: ProjectScanResult): ProjectScanResult {
  return {
    ...result,
    modules: result.modules.map((m) => ({
      ...m,
      discoveredFiles: {
        javaFiles: [...m.discoveredFiles.javaFiles].sort(),
        xmlResources: [...m.discoveredFiles.xmlResources].sort(),
        viewXmlFiles: [...m.discoveredFiles.viewXmlFiles].sort(),
        liquibaseFiles: [...m.discoveredFiles.liquibaseFiles].sort(),
        messageBundles: [...m.discoveredFiles.messageBundles].sort(),
        menuXmlFiles: [...m.discoveredFiles.menuXmlFiles].sort(),
      },
    })),
    entities: sortBy(result.entities, (e) => e.id),
    attributes: sortBy(result.attributes, (a) => a.id),
    relations: sortBy(result.relations, (r) => r.id),
    enums: sortBy(result.enums, (e) => e.id),
    enumValues: sortBy(result.enumValues, (v) => v.id),
    views: sortBy(result.views, (v) => v.id),
    viewDataContainers: sortBy(result.viewDataContainers, (c) => c.id),
    roles: sortBy(result.roles, (r) => r.id),
    roleEntityPolicies: sortBy(result.roleEntityPolicies, (p) => p.id),
    roleEntityAttributePolicies: sortBy(result.roleEntityAttributePolicies, (p) => p.id),
    roleViewPolicies: sortBy(result.roleViewPolicies, (p) => p.id),
    roleMenuPolicies: sortBy(result.roleMenuPolicies, (p) => p.id),
    roleSpecificPolicies: sortBy(result.roleSpecificPolicies, (p) => p.id),
    roleJpqlPolicies: sortBy(result.roleJpqlPolicies, (p) => p.id),
    rolePredicatePolicies: sortBy(result.rolePredicatePolicies, (p) => p.id),
    liquibaseChangelogs: sortBy(result.liquibaseChangelogs, (c) => c.id),
    liquibaseChangesets: sortBy(result.liquibaseChangesets, (c) => c.id),
    liquibaseOperations: sortBy(result.liquibaseOperations, (o) => o.id),
    messageBundles: sortBy(result.messageBundles, (b) => b.id),
    messageEntries: sortBy(result.messageEntries, (e) => e.id),
    menus: sortBy(result.menus, (m) => m.id),
    menuItems: sortBy(result.menuItems, (i) => i.id),
    gaps: sortBy(result.gaps, (g) => `${g.kind}\0${g.path ?? ''}\0${g.message}`),
    unresolved: sortBy(result.unresolved, (u) => `${u.kind}\0${u.symbol ?? ''}\0${u.message}`),
    conflicts: sortBy(result.conflicts, (c) => `${c.kind}\0${c.symbol}`),
    diagnostics: sortBy(result.diagnostics, (d) => d.id),
    dataRepositories: sortBy(result.dataRepositories, (r) => r.id),
    fragments: sortBy(result.fragments, (f) => f.id),
    beans: sortBy(result.beans, (b) => b.id),
    endpoints: sortBy(result.endpoints, (e) => e.id),
    dataStores: sortBy(result.dataStores, (s) => s.id),
    buildScripts: sortBy(result.buildScripts, (f) => f.id),
    configurationFiles: sortBy(result.configurationFiles, (f) => f.id),
    styleFiles: sortBy(result.styleFiles, (f) => f.id),
    deploymentFiles: sortBy(result.deploymentFiles, (f) => f.id),
    projectProperties: result.projectProperties
      ? {
          ...result.projectProperties,
          addOns: sortBy(result.projectProperties.addOns, (a) => a.id),
        }
      : undefined,
  };
}