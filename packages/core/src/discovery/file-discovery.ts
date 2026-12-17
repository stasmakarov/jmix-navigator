import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { DiscoveredFiles } from '../model/index.js';
import { toRepoRelativePath } from './paths.js';

const IGNORED_DIR_NAMES = new Set([
  'build',
  '.gradle',
  'out',
  'node_modules',
  '.git',
]);

const EMPTY_DISCOVERED: DiscoveredFiles = {
  javaFiles: [],
  xmlResources: [],
  viewXmlFiles: [],
  liquibaseFiles: [],
  messageBundles: [],
};

function isAppleDouble(name: string): boolean {
  return name.startsWith('._');
}

async function classifyXmlFile(
  absolutePath: string,
  isView: { value: boolean },
  isLiquibase: { value: boolean },
): Promise<void> {
  if (isView.value && isLiquibase.value) {
    return;
  }
  try {
    const head = await readFile(absolutePath, 'utf8');
    const sample = head.slice(0, 8192);
    if (
      !isView.value &&
      /jmix\.io\/schema\/flowui\/(?:view|main-view)/.test(sample)
    ) {
      isView.value = true;
    }
    if (
      !isView.value &&
      /<view[\s>]/i.test(sample) &&
      !/<databaseChangeLog[\s>]/i.test(sample)
    ) {
      isView.value = true;
    }
    if (
      !isView.value &&
      /<mainView[\s>]/i.test(sample) &&
      !/<databaseChangeLog[\s>]/i.test(sample)
    ) {
      isView.value = true;
    }
    if (
      !isLiquibase.value &&
      (/<databaseChangeLog[\s>]/i.test(sample) ||
        /xmlns[^>]*liquibase/i.test(sample))
    ) {
      isLiquibase.value = true;
    }
  } catch {
    // unreadable — caller may record a gap later
  }
}

function isExcludedDiscoveryPath(
  repoRelativePath: string,
  excludeRoots: readonly string[],
): boolean {
  for (const root of excludeRoots) {
    if (repoRelativePath === root || repoRelativePath.startsWith(`${root}/`)) {
      return true;
    }
  }
  return false;
}

async function walkModuleTree(
  absoluteDir: string,
  workspaceRoot: string,
  moduleRelativeDir: string,
  bucket: DiscoveredFiles,
  excludeRoots: readonly string[],
): Promise<void> {
  let entries;
  try {
    entries = await readdir(absoluteDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (isAppleDouble(entry.name)) {
      continue;
    }
    const absChild = path.join(absoluteDir, entry.name);
    const relFromModule =
      moduleRelativeDir === '.'
        ? entry.name
        : `${moduleRelativeDir}/${entry.name}`;

    if (entry.isDirectory()) {
      if (IGNORED_DIR_NAMES.has(entry.name)) {
        continue;
      }
      const repoRelDir = toRepoRelativePath(absChild, workspaceRoot);
      if (isExcludedDiscoveryPath(repoRelDir, excludeRoots)) {
        continue;
      }
      await walkModuleTree(absChild, workspaceRoot, relFromModule, bucket, excludeRoots);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const repoRel = toRepoRelativePath(absChild, workspaceRoot);
    const posixLower = relFromModule.replace(/\\/g, '/').toLowerCase();

    if (posixLower.endsWith('.java') && posixLower.includes('src/main/java/')) {
      bucket.javaFiles.push(repoRel);
      continue;
    }

    if (posixLower.endsWith('.properties') && /src\/main\/resources\/.*messages[^/]*\.properties$/.test(posixLower)) {
      bucket.messageBundles.push(repoRel);
      continue;
    }

    if (posixLower.endsWith('.xml') && posixLower.includes('src/main/resources/')) {
      bucket.xmlResources.push(repoRel);
      const viewFlag = { value: false };
      const lbFlag = { value: false };
      if (/\/liquibase\//.test(posixLower) || /changelog/i.test(entry.name)) {
        lbFlag.value = true;
      }
      await classifyXmlFile(absChild, viewFlag, lbFlag);
      if (viewFlag.value) {
        bucket.viewXmlFiles.push(repoRel);
      }
      if (lbFlag.value) {
        bucket.liquibaseFiles.push(repoRel);
      }
    }
  }
}

export async function discoverModuleSourceFiles(
  workspaceRoot: string,
  moduleDirectoryRepoRelative: string,
  sourceDiscoveryExcludes: readonly string[] = [],
): Promise<DiscoveredFiles> {
  const moduleAbs = path.join(workspaceRoot, moduleDirectoryRepoRelative);
  const bucket: DiscoveredFiles = {
    javaFiles: [],
    xmlResources: [],
    viewXmlFiles: [],
    liquibaseFiles: [],
    messageBundles: [],
  };
  await walkModuleTree(moduleAbs, workspaceRoot, '.', bucket, sourceDiscoveryExcludes);

  const sortPaths = (arr: string[]) => arr.sort((a, b) => a.localeCompare(b));
  sortPaths(bucket.javaFiles);
  sortPaths(bucket.xmlResources);
  sortPaths(bucket.viewXmlFiles);
  sortPaths(bucket.liquibaseFiles);
  sortPaths(bucket.messageBundles);
  return bucket;
}

export function emptyDiscoveredFiles(): DiscoveredFiles {
  return {
    javaFiles: [...EMPTY_DISCOVERED.javaFiles],
    xmlResources: [...EMPTY_DISCOVERED.xmlResources],
    viewXmlFiles: [...EMPTY_DISCOVERED.viewXmlFiles],
    liquibaseFiles: [...EMPTY_DISCOVERED.liquibaseFiles],
    messageBundles: [...EMPTY_DISCOVERED.messageBundles],
  };
}