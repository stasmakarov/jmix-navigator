import { access } from 'node:fs/promises';
import path from 'node:path';

import {
  gradleProjectPathToModuleName,
  moduleNodeId,
  type GradleModuleInfo,
  type ScanGap,
} from '../model/index.js';
import {
  defaultProjectDirectory,
  parseIncludeBuilds,
  parseIncludeProjects,
} from './gradle-parse.js';
import { isPathInsideWorkspace, toRepoRelativePath } from './paths.js';
import { readTextFileOrNull } from './read-text.js';

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveBuildFile(
  projectDirAbsolute: string,
  workspaceRoot: string,
): Promise<string | undefined> {
  for (const name of ['build.gradle.kts', 'build.gradle']) {
    const abs = path.join(projectDirAbsolute, name);
    if (await pathExists(abs)) {
      return toRepoRelativePath(abs, workspaceRoot);
    }
  }
  return undefined;
}

async function resolveSettingsFile(buildRootAbsolute: string): Promise<string | null> {
  for (const name of ['settings.gradle.kts', 'settings.gradle']) {
    const abs = path.join(buildRootAbsolute, name);
    if (await pathExists(abs)) {
      return abs;
    }
  }
  return null;
}

function gapForIncludeBuild(
  literalPath: string,
  resolvedAbsolute: string,
  workspaceRoot: string,
  buildRootRepoRelative: string,
  exists: boolean,
): ScanGap {
  const inside = isPathInsideWorkspace(resolvedAbsolute, workspaceRoot);
  if (!exists) {
    return {
      kind: 'include-build-missing',
      message: `includeBuild points to a path that does not exist: ${literalPath}`,
      path: literalPath,
      provenance: {
        file: buildRootRepoRelative,
        line: 1,
        confidence: 'explicit',
      },
    };
  }
  if (!inside) {
    return {
      kind: 'include-build-external',
      message: `includeBuild points outside the workspace: ${literalPath}`,
      path: toRepoRelativePath(resolvedAbsolute, workspaceRoot),
      provenance: {
        file: buildRootRepoRelative,
        line: 1,
        confidence: 'explicit',
      },
    };
  }
  return {
    kind: 'skipped-path',
    message: `Unexpected includeBuild state for ${literalPath}`,
    path: literalPath,
  };
}

export interface GradleDiscoveryResult {
  modules: GradleModuleInfo[];
  buildFiles: string[];
  gaps: ScanGap[];
}

interface BuildWalkContext {
  workspaceRoot: string;
  buildRootAbsolute: string;
  buildRootRepoRelative: string;
  moduleNamePrefix: string;
  gaps: ScanGap[];
  modules: GradleModuleInfo[];
  buildFiles: string[];
}

async function registerModule(
  ctx: BuildWalkContext,
  projectPath: string,
  projectDirAbsolute: string,
  sourceDiscoveryExcludes: string[] = [],
): Promise<void> {
  const directory = toRepoRelativePath(projectDirAbsolute, ctx.workspaceRoot);
  const shortName = gradleProjectPathToModuleName(projectPath);
  const moduleName =
    ctx.moduleNamePrefix === ''
      ? shortName
      : `${ctx.moduleNamePrefix}-${shortName}`;
  const id = moduleNodeId(moduleName);
  const buildFile = await resolveBuildFile(projectDirAbsolute, ctx.workspaceRoot);
  if (buildFile) {
    ctx.buildFiles.push(buildFile);
  }

  ctx.modules.push({
    id,
    projectPath,
    name: moduleName,
    directory,
    buildFile,
    buildRoot: ctx.buildRootRepoRelative,
    sourceDiscoveryExcludes:
      sourceDiscoveryExcludes.length > 0 ? [...sourceDiscoveryExcludes] : undefined,
    discoveredFiles: {
      javaFiles: [],
      xmlResources: [],
      viewXmlFiles: [],
      liquibaseFiles: [],
      messageBundles: [],
      menuXmlFiles: [],
    },
  });
}

async function discoverBuildAt(
  workspaceRoot: string,
  buildRootAbsolute: string,
  moduleNamePrefix: string,
  gaps: ScanGap[],
  modules: GradleModuleInfo[],
  buildFiles: string[],
): Promise<void> {
  const buildRootRepoRelative = toRepoRelativePath(buildRootAbsolute, workspaceRoot);
  const ctx: BuildWalkContext = {
    workspaceRoot,
    buildRootAbsolute,
    buildRootRepoRelative,
    moduleNamePrefix,
    gaps,
    modules,
    buildFiles,
  };

  const settingsAbsolute = await resolveSettingsFile(buildRootAbsolute);
  let settingsText: string | null = null;
  let settingsRepoRelative: string | undefined;
  if (settingsAbsolute) {
    settingsText = await readTextFileOrNull(settingsAbsolute);
    settingsRepoRelative = toRepoRelativePath(settingsAbsolute, workspaceRoot);
  }

  if (!settingsText) {
    await registerModule(ctx, ':', buildRootAbsolute);
    return;
  }

  const includes = parseIncludeProjects(settingsText);
  const includeBuilds = parseIncludeBuilds(settingsText);

  const nestedCompositeDirs: string[] = [];
  for (const literal of includeBuilds) {
    const resolved = path.resolve(buildRootAbsolute, literal);
    const exists = await pathExists(resolved);
    const inside = isPathInsideWorkspace(resolved, workspaceRoot);
    if (exists && inside) {
      nestedCompositeDirs.push(toRepoRelativePath(resolved, workspaceRoot));
    }
  }

  if (includes.length === 0) {
    await registerModule(ctx, ':', buildRootAbsolute, nestedCompositeDirs);
  } else {
    for (const projectPath of includes) {
      const relDir = defaultProjectDirectory(projectPath);
      const projectDirAbsolute = path.resolve(buildRootAbsolute, relDir);
      if (await pathExists(projectDirAbsolute)) {
        await registerModule(ctx, projectPath, projectDirAbsolute);
      } else {
        gaps.push({
          kind: 'include-build-missing',
          message: `Included Gradle project directory not found for ${projectPath}`,
          path: toRepoRelativePath(projectDirAbsolute, workspaceRoot),
          provenance: {
            file: settingsRepoRelative ?? buildRootRepoRelative,
            line: 1,
            confidence: 'explicit',
          },
        });
      }
    }
  }

  for (const literal of includeBuilds) {
    const resolved = path.resolve(buildRootAbsolute, literal);
    const exists = await pathExists(resolved);
    const inside = isPathInsideWorkspace(resolved, workspaceRoot);
    if (!exists || !inside) {
      gaps.push(gapForIncludeBuild(literal, resolved, workspaceRoot, buildRootRepoRelative, exists));
      continue;
    }
    const childPrefix =
      moduleNamePrefix === ''
        ? path.basename(resolved).replace(/[^\w.-]+/g, '-')
        : `${moduleNamePrefix}-${path.basename(resolved).replace(/[^\w.-]+/g, '-')}`;
    await discoverBuildAt(
      workspaceRoot,
      resolved,
      childPrefix,
      gaps,
      modules,
      buildFiles,
    );
  }
}

/** Discover Gradle projects under the workspace root (read-only; no Gradle execution). */
export async function discoverGradleModules(
  workspaceRoot: string,
): Promise<GradleDiscoveryResult> {
  const gaps: ScanGap[] = [];
  const modules: GradleModuleInfo[] = [];
  const buildFiles: string[] = [];
  const root = path.resolve(workspaceRoot);
  await discoverBuildAt(root, root, '', gaps, modules, buildFiles);
  return { modules, buildFiles, gaps };
}