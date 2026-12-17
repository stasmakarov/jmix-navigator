import path from 'node:path';

import type { ProjectScanResult } from '../model/index.js';
import { scanJavaSources } from '../scanner/scan-java-sources.js';
import { scanLiquibase } from '../scanner/scan-liquibase.js';
import { scanMenu } from '../scanner/scan-menu.js';
import { scanMessages } from '../scanner/scan-messages.js';
import { scanViews } from '../scanner/scan-views.js';
import { loadDescriptorParseCache } from '../scanner/view/link-views.js';
import { assembleProject } from './assemble-project.js';
import { discoverModuleSourceFiles } from './file-discovery.js';
import { detectJmixProject } from './jmix-detector.js';
import { discoverGradleModules } from './gradle-modules.js';
import { readTextFileOrNull } from './read-text.js';

/**
 * Read-only project discovery: Gradle modules, Jmix detection, source enumeration, and full scan.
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

  const { parseByPath } = await loadDescriptorParseCache(root, modules, (abs) =>
    readTextFileOrNull(abs),
  );

  return assembleProject({
    workspaceRoot: root,
    modules,
    jmix,
    gradleGaps: gaps,
    buildFiles,
    javaScan,
    viewScan,
    liquibaseScan,
    messageScan,
    menuScan,
    viewParseByPath: parseByPath,
  });
}