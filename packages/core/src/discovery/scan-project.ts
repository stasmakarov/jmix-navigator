import path from 'node:path';

import { SCHEMA_VERSION, type ProjectScanResult } from '../model/index.js';
import { resolveJavaModel } from '../resolver/resolve-entities.js';
import { scanJavaSources } from '../scanner/scan-java-sources.js';
import { discoverModuleSourceFiles } from './file-discovery.js';
import { detectJmixProject } from './jmix-detector.js';
import { discoverGradleModules } from './gradle-modules.js';

/**
 * Read-only project discovery: Gradle modules, Jmix detection, source enumeration, and Java scan.
 */
export async function scanProject(workspaceRoot: string): Promise<ProjectScanResult> {
  const root = path.resolve(workspaceRoot);
  const { modules, buildFiles, gaps } = await discoverGradleModules(root);

  for (const mod of modules) {
    mod.discoveredFiles = await discoverModuleSourceFiles(root, mod.directory);
  }

  const jmix = await detectJmixProject(root, buildFiles);

  const javaScan = await scanJavaSources(root, modules);
  const { entities, relations, unresolved, conflicts } = resolveJavaModel(
    javaScan.entities,
    javaScan.relations,
  );

  return {
    schemaVersion: SCHEMA_VERSION,
    workspaceRoot: root,
    jmix,
    modules,
    entities,
    attributes: javaScan.attributes,
    relations,
    enums: javaScan.enums,
    enumValues: javaScan.enumValues,
    views: [],
    viewDataContainers: [],
    gaps: [...gaps, ...javaScan.gaps],
    unresolved,
    conflicts,
  };
}