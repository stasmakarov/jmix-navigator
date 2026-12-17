import path from 'node:path';

import { SCHEMA_VERSION, type ProjectScanResult } from '../model/index.js';
import { resolveJavaModel } from '../resolver/resolve-entities.js';
import { resolveViewModel } from '../resolver/resolve-views.js';
import { scanJavaSources } from '../scanner/scan-java-sources.js';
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
  const { entities, relations, unresolved: entityUnresolved, conflicts: entityConflicts } =
    resolveJavaModel(javaScan.entities, javaScan.relations);
  const {
    views,
    viewDataContainers,
    unresolved: viewUnresolved,
    conflicts: viewConflicts,
  } = resolveViewModel(viewScan.views, viewScan.viewDataContainers, entities);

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
    gaps: [...gaps, ...javaScan.gaps, ...viewScan.gaps],
    unresolved: [...entityUnresolved, ...viewScan.unresolved, ...viewUnresolved],
    conflicts: [...entityConflicts, ...viewConflicts],
  };
}