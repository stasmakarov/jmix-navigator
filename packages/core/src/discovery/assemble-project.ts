import path from 'node:path';

import { runDiagnostics } from '../diagnostics/run-diagnostics.js';
import { SCHEMA_VERSION, type GradleModuleInfo, type ProjectScanResult, type ScanGap } from '../model/index.js';
import { resolveLiquibaseOperations } from '../resolver/resolve-liquibase.js';
import { resolveMenuItems } from '../resolver/resolve-menu.js';
import { resolveJavaModel } from '../resolver/resolve-entities.js';
import { resolveRoleModel } from '../resolver/resolve-roles.js';
import { resolveViewModel } from '../resolver/resolve-views.js';
import type { JavaScanAccum } from '../scanner/scan-java-sources.js';
import type { LiquibaseScanAccum } from '../scanner/scan-liquibase.js';
import type { MenuScanAccum } from '../scanner/scan-menu.js';
import type { MessageScanAccum } from '../scanner/scan-messages.js';
import type { ViewScanAccum } from '../scanner/scan-views.js';
import { extractProjectProperties } from './extract-project-properties.js';
import {
  collectBuildScripts,
  collectConfigurationFiles,
  collectDataStores,
  collectDeploymentFiles,
  collectStyleFiles,
  mergeConfigurationFiles,
} from './scan-project-structure.js';
import {
  attachBeanEntityRefs,
  buildJavaSourcesByFqn,
  resolveDataRepositoryEntities,
} from '../scanner/java/extract-infrastructure.js';
import { linkFragmentsFromDescriptors } from '../scanner/view/link-fragments.js';
import { readTextFileOrNull } from './read-text.js';
import type { JmixProjectInfo } from '../model/project.js';
import type { ViewParseEntry } from './file-parse-cache.js';

export interface AssembleProjectInput {
  workspaceRoot: string;
  modules: GradleModuleInfo[];
  jmix: JmixProjectInfo;
  gradleGaps: ScanGap[];
  buildFiles: string[];
  javaScan: JavaScanAccum;
  viewScan: ViewScanAccum;
  liquibaseScan: LiquibaseScanAccum;
  messageScan: MessageScanAccum;
  menuScan: MenuScanAccum;
  viewParseByPath: Map<string, ViewParseEntry>;
  extraGaps?: ScanGap[];
}

export async function assembleProject(input: AssembleProjectInput): Promise<ProjectScanResult> {
  const root = path.resolve(input.workspaceRoot);

  const { entities, relations, unresolved: entityUnresolved, conflicts: entityConflicts } =
    resolveJavaModel(input.javaScan.entities, input.javaScan.relations);
  const {
    views,
    viewDataContainers,
    unresolved: viewUnresolved,
    conflicts: viewConflicts,
  } = resolveViewModel(input.viewScan.views, input.viewScan.viewDataContainers, entities);

  const { menuItems, unresolved: menuUnresolved } = resolveMenuItems(
    input.menuScan.menuItems,
    views,
  );

  const roleResolved = resolveRoleModel(
    {
      roles: input.javaScan.roles,
      roleEntityPolicies: input.javaScan.roleEntityPolicies,
      roleEntityAttributePolicies: input.javaScan.roleEntityAttributePolicies,
      roleViewPolicies: input.javaScan.roleViewPolicies,
      roleMenuPolicies: input.javaScan.roleMenuPolicies,
      roleJpqlPolicies: input.javaScan.roleJpqlPolicies,
      rolePredicatePolicies: input.javaScan.rolePredicatePolicies,
    },
    entities,
    views,
    menuItems,
  );

  const liquibaseOperations = resolveLiquibaseOperations(
    input.liquibaseScan.liquibaseOperations,
    entities,
  );

  const projectProperties = input.jmix.isJmixProject
    ? await extractProjectProperties(
        root,
        input.modules,
        input.buildFiles,
        entities,
        views,
      )
    : undefined;

  const dataRepositories = resolveDataRepositoryEntities(
    input.javaScan.dataRepositories,
    entities,
  );

  const fragments = linkFragmentsFromDescriptors(input.javaScan.fragments, input.modules);

  const javaSources = await buildJavaSourcesByFqnAsync(root, input.modules);

  const beans = dedupeBeans(attachBeanEntityRefs(input.javaScan.beans, entities, javaSources));

  const endpoints = [...input.javaScan.endpoints].sort((a, b) => a.id.localeCompare(b.id));

  const liquibaseChangelogs = input.liquibaseScan.liquibaseChangelogs;
  const buildScripts = input.jmix.isJmixProject
    ? await collectBuildScripts(root, input.modules, input.buildFiles)
    : [];
  const configurationFilesFromDisk = input.jmix.isJmixProject
    ? await collectConfigurationFiles(root, input.modules)
    : [];
  const configurationFiles = mergeConfigurationFiles(
    configurationFilesFromDisk,
    input.javaScan.configurationFiles,
  );
  const styleFiles = input.jmix.isJmixProject
    ? await collectStyleFiles(root, input.modules)
    : [];
  const deploymentFiles = input.jmix.isJmixProject
    ? await collectDeploymentFiles(root, input.modules)
    : [];
  const dataStores = input.jmix.isJmixProject
    ? await collectDataStores(root, input.modules, liquibaseChangelogs)
    : [];

  const scan: ProjectScanResult = {
    schemaVersion: SCHEMA_VERSION,
    workspaceRoot: root,
    jmix: input.jmix,
    projectProperties,
    modules: input.modules,
    entities,
    attributes: input.javaScan.attributes,
    relations,
    enums: input.javaScan.enums,
    enumValues: input.javaScan.enumValues,
    views,
    viewDataContainers,
    roles: roleResolved.roles,
    roleEntityPolicies: roleResolved.roleEntityPolicies,
    roleEntityAttributePolicies: roleResolved.roleEntityAttributePolicies,
    roleViewPolicies: roleResolved.roleViewPolicies,
    roleMenuPolicies: roleResolved.roleMenuPolicies,
    roleSpecificPolicies: input.javaScan.roleSpecificPolicies,
    roleJpqlPolicies: roleResolved.roleJpqlPolicies,
    rolePredicatePolicies: roleResolved.rolePredicatePolicies,
    liquibaseChangelogs: input.liquibaseScan.liquibaseChangelogs,
    liquibaseChangesets: input.liquibaseScan.liquibaseChangesets,
    liquibaseOperations,
    messageBundles: input.messageScan.messageBundles,
    messageEntries: input.messageScan.messageEntries,
    menus: input.menuScan.menus,
    menuItems,
    dataRepositories,
    fragments,
    beans,
    endpoints,
    dataStores,
    buildScripts,
    configurationFiles,
    styleFiles,
    deploymentFiles,
    gaps: [
      ...input.gradleGaps,
      ...input.javaScan.gaps,
      ...input.viewScan.gaps,
      ...input.liquibaseScan.gaps,
      ...input.messageScan.gaps,
      ...input.menuScan.gaps,
      ...(input.extraGaps ?? []),
    ],
    unresolved: [
      ...entityUnresolved,
      ...input.viewScan.unresolved,
      ...viewUnresolved,
      ...menuUnresolved,
      ...roleResolved.unresolved,
    ],
    conflicts: [...entityConflicts, ...viewConflicts],
    diagnostics: [],
  };

  scan.diagnostics = runDiagnostics({ scan, viewParseByPath: input.viewParseByPath });
  return scan;
}

async function buildJavaSourcesByFqnAsync(
  workspaceRoot: string,
  modules: AssembleProjectInput['modules'],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const mod of modules) {
    for (const rel of mod.discoveredFiles.javaFiles) {
      const text = await readTextFileOrNull(path.join(workspaceRoot, rel));
      if (!text) {
        continue;
      }
      for (const [fqn, src] of buildJavaSourcesByFqn(
        [{ discoveredFiles: { javaFiles: [rel] } }],
        () => text,
      )) {
        map.set(fqn, src);
      }
    }
  }
  return map;
}

function dedupeBeans(beans: Awaited<ReturnType<typeof attachBeanEntityRefs>>) {
  const byId = new Map<string, (typeof beans)[0]>();
  for (const bean of beans) {
    const existing = byId.get(bean.id);
    if (!existing) {
      byId.set(bean.id, bean);
      continue;
    }
    const refs = new Set([...existing.referencedEntityIds, ...bean.referencedEntityIds]);
    byId.set(bean.id, {
      ...existing,
      referencedEntityIds: [...refs].sort(),
      entityRefConfidence: refs.size > 0 ? 'heuristic' : existing.entityRefConfidence,
    });
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}