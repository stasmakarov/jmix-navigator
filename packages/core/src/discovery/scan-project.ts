import path from 'node:path';

import { SCHEMA_VERSION, type ProjectScanResult } from '../model/index.js';
import { resolveLiquibaseOperations } from '../resolver/resolve-liquibase.js';
import { resolveMenuItems } from '../resolver/resolve-menu.js';
import { resolveJavaModel } from '../resolver/resolve-entities.js';
import { resolveRoleModel } from '../resolver/resolve-roles.js';
import { resolveViewModel } from '../resolver/resolve-views.js';
import { scanJavaSources } from '../scanner/scan-java-sources.js';
import { scanLiquibase } from '../scanner/scan-liquibase.js';
import { scanMenu } from '../scanner/scan-menu.js';
import { scanMessages } from '../scanner/scan-messages.js';
import { scanViews } from '../scanner/scan-views.js';
import { discoverModuleSourceFiles } from './file-discovery.js';
import { extractProjectProperties } from './extract-project-properties.js';
import { detectJmixProject } from './jmix-detector.js';
import { discoverGradleModules } from './gradle-modules.js';

/**
 * Read-only project discovery: Gradle modules, Jmix detection, source enumeration, and Java scan.
 */
export async function scanProject(workspaceRoot: string): Promise<ProjectScanResult> {
  const root = path.resolve(workspaceRoot);
  const { modules, buildFiles, gaps } = await discoverGradleModules(root);

  for (const mod of modules) {
    mod.discoveredFiles = await discoverModuleSourceFiles(
      root,
      mod.directory,
      mod.sourceDiscoveryExcludes ?? [],
    );
  }

  const jmix = await detectJmixProject(root, buildFiles);

  const javaScan = await scanJavaSources(root, modules);
  const viewScan = await scanViews(root, modules, javaScan.views);
  const liquibaseScan = await scanLiquibase(root, modules);
  const messageScan = await scanMessages(root, modules);
  const menuScan = await scanMenu(root, modules);

  const { entities, relations, unresolved: entityUnresolved, conflicts: entityConflicts } =
    resolveJavaModel(javaScan.entities, javaScan.relations);
  const {
    views,
    viewDataContainers,
    unresolved: viewUnresolved,
    conflicts: viewConflicts,
  } = resolveViewModel(viewScan.views, viewScan.viewDataContainers, entities);

  const { menuItems, unresolved: menuUnresolved } = resolveMenuItems(menuScan.menuItems, views);

  const roleResolved = resolveRoleModel(
    {
      roles: javaScan.roles,
      roleEntityPolicies: javaScan.roleEntityPolicies,
      roleEntityAttributePolicies: javaScan.roleEntityAttributePolicies,
      roleViewPolicies: javaScan.roleViewPolicies,
      roleMenuPolicies: javaScan.roleMenuPolicies,
      roleJpqlPolicies: javaScan.roleJpqlPolicies,
      rolePredicatePolicies: javaScan.rolePredicatePolicies,
    },
    entities,
    views,
    menuItems,
  );

  const liquibaseOperations = resolveLiquibaseOperations(
    liquibaseScan.liquibaseOperations,
    entities,
  );

  const projectProperties = jmix.isJmixProject
    ? await extractProjectProperties(root, modules, buildFiles, entities, views)
    : undefined;

  return {
    schemaVersion: SCHEMA_VERSION,
    workspaceRoot: root,
    jmix,
    projectProperties,
    modules,
    entities,
    attributes: javaScan.attributes,
    relations,
    enums: javaScan.enums,
    enumValues: javaScan.enumValues,
    views,
    viewDataContainers,
    roles: roleResolved.roles,
    roleEntityPolicies: roleResolved.roleEntityPolicies,
    roleEntityAttributePolicies: roleResolved.roleEntityAttributePolicies,
    roleViewPolicies: roleResolved.roleViewPolicies,
    roleMenuPolicies: roleResolved.roleMenuPolicies,
    roleSpecificPolicies: javaScan.roleSpecificPolicies,
    roleJpqlPolicies: roleResolved.roleJpqlPolicies,
    rolePredicatePolicies: roleResolved.rolePredicatePolicies,
    liquibaseChangelogs: liquibaseScan.liquibaseChangelogs,
    liquibaseChangesets: liquibaseScan.liquibaseChangesets,
    liquibaseOperations,
    messageBundles: messageScan.messageBundles,
    messageEntries: messageScan.messageEntries,
    menus: menuScan.menus,
    menuItems,
    gaps: [
      ...gaps,
      ...javaScan.gaps,
      ...viewScan.gaps,
      ...liquibaseScan.gaps,
      ...messageScan.gaps,
      ...menuScan.gaps,
    ],
    unresolved: [
      ...entityUnresolved,
      ...viewScan.unresolved,
      ...viewUnresolved,
      ...menuUnresolved,
      ...roleResolved.unresolved,
    ],
    conflicts: [...entityConflicts, ...viewConflicts],
  };
}