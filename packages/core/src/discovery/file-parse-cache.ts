import path from 'node:path';

import type { GradleModuleInfo, ScanGap } from '../model/index.js';
import { messageBundleNodeId } from '../model/index.js';
import { extractJavaFileFacts, type JavaFileFacts } from '../scanner/java/extract-file-facts.js';
import {
  messageBundleMetadataFromPath,
  parseMessagePropertiesFile,
} from '../scanner/properties/parse-messages.js';
import type { LiquibaseScanAccum } from '../scanner/scan-liquibase.js';
import type { MenuScanAccum } from '../scanner/scan-menu.js';
import type { MessageScanAccum } from '../scanner/scan-messages.js';
import type { JavaScanAccum } from '../scanner/scan-java-sources.js';
import type { ViewScanAccum } from '../scanner/scan-views.js';
import { linkViewsFromDescriptors } from '../scanner/view/link-views.js';
import { sortLiquibaseOperationsInPlace } from '../scanner/liquibase-op-order.js';
import { parseLiquibaseChangelogXml } from '../scanner/xml/parse-liquibase.js';
import { parseMenuConfigXml } from '../scanner/xml/parse-menu-config.js';
import {
  isFlowUiFragmentDescriptorXml,
  parseViewDescriptorXml,
  type ParsedViewDescriptor,
} from '../scanner/xml/parse-view-descriptor.js';

export type ViewParseEntry = ParsedViewDescriptor | 'parse-error' | 'fragment';

export type FileParseEntry =
  | { kind: 'java'; path: string; moduleId: string; facts: JavaFileFacts }
  | { kind: 'view'; path: string; moduleId: string; parsed: ViewParseEntry; gaps: ScanGap[] }
  | { kind: 'liquibase'; path: string; moduleId: string; parsed: ReturnType<typeof parseLiquibaseChangelogXml> }
  | { kind: 'messages'; path: string; moduleId: string; bundleId: string; entries: MessageScanAccum['messageEntries']; bundle: MessageScanAccum['messageBundles'][0]; gaps: ScanGap[] }
  | { kind: 'menu'; path: string; moduleId: string; parsed: ReturnType<typeof parseMenuConfigXml> }
  | { kind: 'unreadable'; path: string; moduleId: string; gap: ScanGap };

export function parseFileContent(
  repoRelPath: string,
  moduleId: string,
  text: string | null,
  moduleDirectory = '.',
  discoveredViewXml: ReadonlySet<string> = new Set(),
  discoveredXmlResources: ReadonlySet<string> = new Set(),
): FileParseEntry {
  const posix = repoRelPath.replace(/\\/g, '/').toLowerCase();

  if (text === null) {
    return {
      kind: 'unreadable',
      path: repoRelPath,
      moduleId,
      gap: {
        kind: 'unreadable-file',
        message: 'Could not read file',
        path: repoRelPath,
      },
    };
  }

  if (posix.endsWith('.java') && posix.includes('src/main/java/')) {
    return {
      kind: 'java',
      path: repoRelPath,
      moduleId,
      facts: extractJavaFileFacts(
        text,
        repoRelPath,
        moduleId,
        moduleDirectory,
        discoveredViewXml,
        discoveredXmlResources,
      ),
    };
  }

  if (posix.endsWith('.properties') && /src\/main\/resources\/.*messages[^/]*\.properties$/.test(posix)) {
    const meta = messageBundleMetadataFromPath(repoRelPath);
    const bundleId = messageBundleNodeId(moduleId, meta.logicalName, meta.locale);
    const bundle = {
      id: bundleId,
      moduleId,
      file: repoRelPath,
      locale: meta.locale,
      logicalName: meta.logicalName,
      packagePrefix: meta.packagePrefix,
      provenance: { file: repoRelPath, line: 1, confidence: 'explicit' as const },
    };
    const parsed = parseMessagePropertiesFile(
      text,
      repoRelPath,
      moduleId,
      bundleId,
      meta.locale,
      meta.packagePrefix,
    );
    return {
      kind: 'messages',
      path: repoRelPath,
      moduleId,
      bundleId,
      bundle,
      entries: parsed.entries,
      gaps: parsed.gaps,
    };
  }

  if (posix.endsWith('.xml') && posix.includes('src/main/resources/')) {
    if (posix.includes('/liquibase/') || /changelog/i.test(path.basename(repoRelPath))) {
      return {
        kind: 'liquibase',
        path: repoRelPath,
        moduleId,
        parsed: parseLiquibaseChangelogXml(text, repoRelPath, moduleId),
      };
    }
    if (/\/menu\.xml$/.test(posix) || basenameIsMenu(repoRelPath)) {
      return {
        kind: 'menu',
        path: repoRelPath,
        moduleId,
        parsed: parseMenuConfigXml(text, repoRelPath, moduleId),
      };
    }
    if (isFlowUiFragmentDescriptorXml(text)) {
      return {
        kind: 'view',
        path: repoRelPath,
        moduleId,
        parsed: 'fragment',
        gaps: [],
      };
    }
    const viewResult = parseViewDescriptorXml(text, repoRelPath);
    if (viewResult.ok) {
      return {
        kind: 'view',
        path: repoRelPath,
        moduleId,
        parsed: viewResult.descriptor,
        gaps: [],
      };
    }
    return {
      kind: 'view',
      path: repoRelPath,
      moduleId,
      parsed: 'parse-error',
      gaps: viewResult.gaps,
    };
  }

  return {
    kind: 'unreadable',
    path: repoRelPath,
    moduleId,
    gap: {
      kind: 'skipped-path',
      message: 'Path not classified for incremental parse',
      path: repoRelPath,
    },
  };
}

function basenameIsMenu(repoRelPath: string): boolean {
  return path.basename(repoRelPath).toLowerCase() === 'menu.xml';
}

export function aggregateScansFromCache(
  modules: GradleModuleInfo[],
  cache: Map<string, FileParseEntry>,
): {
  javaScan: JavaScanAccum;
  liquibaseScan: LiquibaseScanAccum;
  messageScan: MessageScanAccum;
  menuScan: MenuScanAccum;
  viewParseByPath: Map<string, ViewParseEntry>;
  extraGaps: ScanGap[];
} {
  const javaScan: JavaScanAccum = {
    entities: [],
    attributes: [],
    relations: [],
    enums: [],
    enumValues: [],
    views: [],
    roles: [],
    roleEntityPolicies: [],
    roleEntityAttributePolicies: [],
    roleViewPolicies: [],
    roleMenuPolicies: [],
    roleSpecificPolicies: [],
    roleJpqlPolicies: [],
    rolePredicatePolicies: [],
    dataRepositories: [],
    fragments: [],
    beans: [],
    endpoints: [],
    configurationFiles: [],
    gaps: [],
  };
  const liquibaseScan: LiquibaseScanAccum = {
    liquibaseChangelogs: [],
    liquibaseChangesets: [],
    liquibaseOperations: [],
    gaps: [],
  };
  const messageScan: MessageScanAccum = {
    messageBundles: [],
    messageEntries: [],
    gaps: [],
  };
  const menuScan: MenuScanAccum = {
    menus: [],
    menuItems: [],
    gaps: [],
  };
  const viewParseByPath = new Map<string, ViewParseEntry>();
  const extraGaps: ScanGap[] = [];

  const consume = (repoRel: string) => {
    const entry = cache.get(repoRel);
    if (!entry) {
      extraGaps.push({
        kind: 'unreadable-file',
        message: 'File missing from parse cache',
        path: repoRel,
      });
      return;
    }
    switch (entry.kind) {
      case 'java': {
        const f = entry.facts;
        javaScan.gaps.push(...f.gaps);
        javaScan.entities.push(...f.entities);
        javaScan.attributes.push(...f.attributes);
        javaScan.relations.push(...f.relations);
        javaScan.enums.push(...f.enums);
        javaScan.enumValues.push(...f.enumValues);
        javaScan.views.push(...f.views);
        javaScan.roles.push(...f.roles);
        javaScan.roleEntityPolicies.push(...f.roleEntityPolicies);
        javaScan.roleEntityAttributePolicies.push(...f.roleEntityAttributePolicies);
        javaScan.roleViewPolicies.push(...f.roleViewPolicies);
        javaScan.roleMenuPolicies.push(...f.roleMenuPolicies);
        javaScan.roleSpecificPolicies.push(...f.roleSpecificPolicies);
        javaScan.roleJpqlPolicies.push(...f.roleJpqlPolicies);
        javaScan.rolePredicatePolicies.push(...f.rolePredicatePolicies);
        javaScan.dataRepositories.push(...f.dataRepositories);
        javaScan.fragments.push(...f.fragments);
        javaScan.beans.push(...f.beans);
        javaScan.endpoints.push(...f.endpoints);
        javaScan.configurationFiles.push(...f.configurationFiles);
        break;
      }
      case 'view':
        viewParseByPath.set(entry.path, entry.parsed);
        if (entry.gaps.length > 0) {
          extraGaps.push(...entry.gaps);
        }
        break;
      case 'liquibase': {
        const p = entry.parsed;
        liquibaseScan.gaps.push(...p.gaps);
        if (p.changelog) {
          liquibaseScan.liquibaseChangelogs.push(p.changelog);
        }
        liquibaseScan.liquibaseChangesets.push(...p.changesets);
        liquibaseScan.liquibaseOperations.push(...p.operations);
        break;
      }
      case 'messages':
        messageScan.messageBundles.push(entry.bundle);
        messageScan.messageEntries.push(...entry.entries);
        messageScan.gaps.push(...entry.gaps);
        break;
      case 'menu': {
        const p = entry.parsed;
        menuScan.gaps.push(...p.gaps);
        if (p.menu) {
          menuScan.menus.push(p.menu);
        }
        menuScan.menuItems.push(...p.items);
        break;
      }
      case 'unreadable': {
        const gap = entry.gap;
        const p = entry.path.replace(/\\/g, '/').toLowerCase();
        if (p.endsWith('.java')) {
          javaScan.gaps.push(gap);
        } else if (p.includes('/liquibase/') || /changelog/.test(p)) {
          liquibaseScan.gaps.push(gap);
        } else if (p.includes('messages') && p.endsWith('.properties')) {
          messageScan.gaps.push(gap);
        } else if (p.endsWith('menu.xml')) {
          menuScan.gaps.push(gap);
        } else if (p.endsWith('.xml')) {
          extraGaps.push(gap);
        } else {
          extraGaps.push(gap);
        }
        break;
      }
      default:
        break;
    }
  };

  for (const mod of modules) {
    const files = mod.discoveredFiles;
    for (const rel of files.javaFiles) {
      consume(rel);
    }
    for (const rel of files.viewXmlFiles) {
      consume(rel);
    }
    for (const rel of files.liquibaseFiles) {
      consume(rel);
    }
    for (const rel of files.messageBundles) {
      consume(rel);
    }
    for (const rel of files.menuXmlFiles) {
      consume(rel);
    }
  }

  const sortById = <T extends { id: string }>(arr: T[]) =>
    arr.sort((a, b) => a.id.localeCompare(b.id));
  sortById(javaScan.dataRepositories);
  sortById(javaScan.fragments);
  sortById(javaScan.beans);
  sortById(javaScan.endpoints);
  sortById(javaScan.roles);
  sortById(javaScan.roleEntityPolicies);
  sortById(javaScan.roleEntityAttributePolicies);
  sortById(javaScan.roleViewPolicies);
  sortById(javaScan.roleMenuPolicies);
  sortById(javaScan.roleSpecificPolicies);
  sortById(javaScan.roleJpqlPolicies);
  sortById(javaScan.rolePredicatePolicies);
  liquibaseScan.liquibaseChangelogs.sort((a, b) => a.id.localeCompare(b.id));
  liquibaseScan.liquibaseChangesets.sort((a, b) => a.id.localeCompare(b.id));
  sortLiquibaseOperationsInPlace(liquibaseScan.liquibaseOperations);
  messageScan.messageBundles.sort((a, b) => a.id.localeCompare(b.id));
  messageScan.messageEntries.sort((a, b) => a.id.localeCompare(b.id));
  menuScan.menus.sort((a, b) => a.id.localeCompare(b.id));
  menuScan.menuItems.sort((a, b) => a.id.localeCompare(b.id));

  return { javaScan, liquibaseScan, messageScan, menuScan, viewParseByPath, extraGaps };
}

export function buildViewScanFromCache(
  modules: GradleModuleInfo[],
  controllerViews: JavaScanAccum['views'],
  viewParseByPath: Map<string, ViewParseEntry>,
  parseGaps: ScanGap[],
): ViewScanAccum {
  const linked = linkViewsFromDescriptors(controllerViews, modules, viewParseByPath);
  return {
    views: linked.views,
    viewDataContainers: linked.viewDataContainers,
    gaps: [...parseGaps, ...linked.gaps],
    unresolved: linked.unresolved,
  };
}