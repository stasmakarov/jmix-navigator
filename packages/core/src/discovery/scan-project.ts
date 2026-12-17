import path from 'node:path';

import { SCHEMA_VERSION, type ProjectScanResult } from '../model/index.js';
import { discoverModuleSourceFiles } from './file-discovery.js';
import { detectJmixProject } from './jmix-detector.js';
import { discoverGradleModules } from './gradle-modules.js';

/**
 * Read-only project discovery: Gradle modules, Jmix detection, and source file enumeration.
 * Entity/view parsing is filled in by later scanner stages; fact arrays start empty.
 */
export async function scanProject(workspaceRoot: string): Promise<ProjectScanResult> {
  const root = path.resolve(workspaceRoot);
  const { modules, buildFiles, gaps } = await discoverGradleModules(root);

  for (const mod of modules) {
    mod.discoveredFiles = await discoverModuleSourceFiles(root, mod.directory);
  }

  const jmix = await detectJmixProject(root, buildFiles);

  return {
    schemaVersion: SCHEMA_VERSION,
    workspaceRoot: root,
    jmix,
    modules,
    entities: [],
    attributes: [],
    relations: [],
    enums: [],
    enumValues: [],
    views: [],
    viewDataContainers: [],
    gaps,
    unresolved: [],
    conflicts: [],
  };
}