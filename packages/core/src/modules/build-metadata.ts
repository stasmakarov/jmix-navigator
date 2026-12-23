import path from 'node:path';

import { discoverGradleModules } from '../discovery/gradle-modules.js';
import { discoverModuleSourceFiles } from '../discovery/file-discovery.js';
import { parseIncludeProjects } from '../discovery/gradle-parse.js';
import { toRepoRelativePath } from '../discovery/paths.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { gradleProjectPathToModuleName, moduleNodeId, type GradleModuleInfo } from '../model/index.js';
import type { BuildMapEntry, ModuleMapModule, ModuleRole, ModuleSizes } from './types.js';

const GRADLE_PROJECT_DEP_RE =
  /project\s*\(\s*(?:path\s*:\s*)?['"]([^'"]+)['"]/g;
const GROUP_GROOVY_RE = /\bgroup\s*=\s*['"]([^'"]+)['"]/m;
const GROUP_KOTLIN_RE = /\bgroup\s*=\s*"([^"]+)"/m;
const VERSION_GROOVY_RE = /\bversion\s*=\s*['"]([^'"]+)['"]/m;
const VERSION_KOTLIN_RE = /\bversion\s*=\s*"([^"]+)"/m;
const ARCHIVES_NAME_RE = /(?:^|\s)(?:base\.)?archivesName\s*=\s*['"]([^'"]+)['"]/m;
const BOM_VERSION_RE = /bomVersion\s*=\s*['"]([^'"]+)['"]/m;
const JMIX_PLUGIN_VERSION_RE =
  /id\s+['"]io\.jmix(?:\.gradle)?['"]\s+version\s+['"]([^'"]+)['"]/m;
const SPRING_BOOT_PLUGIN_RE =
  /\b(?:id|plugin)\s*(?:\(\s*)?['"]org\.springframework\.boot['"]/m;

export interface ParsedModuleBuildFile {
  group?: string;
  version?: string;
  archivesName?: string;
  bomVersion?: string;
  jmixPluginVersion?: string;
  hasSpringBootPlugin: boolean;
  projectDependencies: string[];
  coordinateDependencies: string[];
}

const IO_JMIX_COORD_DEP_GROOVY_RE =
  /(?:implementation|api|runtimeOnly|compileOnly|testImplementation)\s*\(?['"]([^'"]+)['"]\)?/gm;

export function parseModuleBuildFile(content: string): ParsedModuleBuildFile {
  const projectDependencies: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = GRADLE_PROJECT_DEP_RE.exec(content)) !== null) {
    const raw = m[1].trim();
    projectDependencies.push(raw.startsWith(':') ? raw : `:${raw}`);
  }

  const coordDeps: string[] = [];
  let depMatch: RegExpExecArray | null;
  while ((depMatch = IO_JMIX_COORD_DEP_GROOVY_RE.exec(content)) !== null) {
    const coord = depMatch[1]?.trim();
    if (coord && coord.includes(':')) {
      coordDeps.push(coord);
    }
  }

  const group =
    content.match(GROUP_GROOVY_RE)?.[1] ?? content.match(GROUP_KOTLIN_RE)?.[1];
  const version =
    content.match(VERSION_GROOVY_RE)?.[1] ?? content.match(VERSION_KOTLIN_RE)?.[1];
  const archivesName = content.match(ARCHIVES_NAME_RE)?.[1];
  const bomVersion = content.match(BOM_VERSION_RE)?.[1];
  const jmixPluginVersion = content.match(JMIX_PLUGIN_VERSION_RE)?.[1];

  return {
    group,
    version,
    archivesName,
    bomVersion,
    jmixPluginVersion,
    hasSpringBootPlugin: SPRING_BOOT_PLUGIN_RE.test(content),
    projectDependencies,
    coordinateDependencies: coordDeps,
  };
}

function buildIdFromDir(repoRelativeDir: string): string {
  const normalized = repoRelativeDir === '.' ? '' : repoRelativeDir.replace(/\/$/, '');
  return `build:${normalized || 'root'}`;
}

function inferRoleFromSignals(input: {
  parsed: ParsedModuleBuildFile;
  rootBuildText?: string;
  hasSpringBootApplication: boolean;
  viewCount: number;
  coordinateDeps: string[];
}): ModuleRole {
  if (input.parsed.hasSpringBootPlugin || input.hasSpringBootApplication) {
    return 'app';
  }

  const deps = [
    ...input.parsed.coordinateDependencies,
    ...input.coordinateDeps,
  ].join('\n');

  if (/io\.jmix\.flowui|flowui-starter|jmix-flowui/.test(deps)) {
    return 'flowui';
  }

  if (
    /-starter['":]|AutoConfiguration|spring\.factories/.test(deps) ||
    /starter['":]/.test(deps)
  ) {
    if (!/flowui-starter/.test(deps) || input.viewCount === 0) {
      if (/starter/.test(deps)) {
        return 'starter';
      }
    }
  }

  if (
    /rest-starter|kafka|amqp|rabbit|camel|websocket|graphql|notifications/.test(deps) ||
    /integration/.test(deps)
  ) {
    return 'integration';
  }

  if (/io\.jmix\.core|jmix-core/.test(deps) || input.parsed.bomVersion) {
    if (!/flowui/.test(deps)) {
      return 'core';
    }
  }

  return 'unknown';
}

async function readBuildAndSettings(
  buildRootAbs: string,
  workspaceRoot: string,
): Promise<{ settingsText: string | null; settingsRel?: string; buildRootRel: string }> {
  const buildRootRel = toRepoRelativePath(buildRootAbs, workspaceRoot);
  for (const name of ['settings.gradle.kts', 'settings.gradle']) {
    const abs = path.join(buildRootAbs, name);
    const text = await readTextFileOrNull(abs);
    if (text !== null) {
      return {
        settingsText: text,
        settingsRel: toRepoRelativePath(abs, workspaceRoot),
        buildRootRel,
      };
    }
  }
  return { settingsText: null, buildRootRel };
}

export interface CollectBuildMetadataResult {
  builds: BuildMapEntry[];
  modules: ModuleMapModule[];
  gradleModules: GradleModuleInfo[];
  /** Composite coordinate → module id */
  coordinateToModuleId: Map<string, string>;
  /** Per module id parsed build metadata */
  parsedByModuleId: Map<string, ParsedModuleBuildFile>;
  /** Per build id merged bom/plugin version */
  buildVersions: Map<string, { bomVersion?: string; jmixPluginVersion?: string; group?: string }>;
}

async function hasSpringBootApplicationInModule(
  workspaceRoot: string,
  moduleDir: string,
): Promise<boolean> {
  const discovered = await discoverModuleSourceFiles(workspaceRoot, moduleDir, []);
  for (const file of discovered.javaFiles) {
    const text = await readTextFileOrNull(path.join(workspaceRoot, file));
    if (text && /@SpringBootApplication\b/.test(text)) {
      return true;
    }
  }
  return false;
}

function countServiceAnnotations(javaFiles: string[], texts: Map<string, string>): number {
  let count = 0;
  for (const file of javaFiles) {
    const text = texts.get(file);
    if (text && /@Service\b/.test(text)) {
      count += 1;
    }
  }
  return count;
}

async function loadJavaTexts(
  workspaceRoot: string,
  javaFiles: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const rel of javaFiles) {
    const text = await readTextFileOrNull(path.join(workspaceRoot, rel));
    if (text !== null) {
      map.set(rel, text);
    }
  }
  return map;
}

function sizesFromDiscovered(
  discovered: Awaited<ReturnType<typeof discoverModuleSourceFiles>>,
  javaTexts: Map<string, string>,
  entityCount: number,
  viewCount: number,
): ModuleSizes {
  const services = countServiceAnnotations(discovered.javaFiles, javaTexts);
  return {
    entities: entityCount,
    views: viewCount,
    services,
    liquibase: discovered.liquibaseFiles.length,
  };
}

export async function collectBuildMetadata(workspaceRoot: string): Promise<CollectBuildMetadataResult> {
  const root = path.resolve(workspaceRoot);
  const { modules: gradleModules } = await discoverGradleModules(root);

  const buildsByDir = new Map<string, BuildMapEntry>();
  const parsedByModuleId = new Map<string, ParsedModuleBuildFile>();
  const coordinateToModuleId = new Map<string, string>();
  const buildVersions = new Map<string, { bomVersion?: string; jmixPluginVersion?: string; group?: string }>();

  for (const mod of gradleModules) {
    const buildDir = mod.buildRoot;
    if (!buildsByDir.has(buildDir)) {
      const buildAbs = path.join(root, buildDir === '.' ? '' : buildDir);
      const { settingsText, buildRootRel } = await readBuildAndSettings(buildAbs, root);
      const subprojects = settingsText ? parseIncludeProjects(settingsText) : [mod.projectPath];
      const rootBuildText =
        (await readTextFileOrNull(path.join(buildAbs, 'build.gradle'))) ??
        (await readTextFileOrNull(path.join(buildAbs, 'build.gradle.kts'))) ??
        '';
      const rootParsed = rootBuildText ? parseModuleBuildFile(rootBuildText) : undefined;
      const entry: BuildMapEntry = {
        id: buildIdFromDir(buildRootRel),
        dir: buildRootRel === '.' ? '.' : buildRootRel,
        group: rootParsed?.group,
        version: rootParsed?.version,
        bomVersion: rootParsed?.bomVersion,
        jmixPluginVersion: rootParsed?.jmixPluginVersion,
        subprojects:
          subprojects.length > 0 ? [...subprojects].sort() : [':'].sort(),
      };
      buildsByDir.set(buildDir, entry);
      buildVersions.set(entry.id, {
        bomVersion: entry.bomVersion,
        jmixPluginVersion: entry.jmixPluginVersion,
        group: entry.group,
      });
    }
  }

  const moduleResults: ModuleMapModule[] = [];

  for (const mod of gradleModules) {
    mod.discoveredFiles = await discoverModuleSourceFiles(
      root,
      mod.directory,
      mod.sourceDiscoveryExcludes ?? [],
    );

    let buildText = '';
    if (mod.buildFile) {
      buildText = (await readTextFileOrNull(path.join(root, mod.buildFile))) ?? '';
    }
    const parsed = buildText ? parseModuleBuildFile(buildText) : parseModuleBuildFile('');
    parsedByModuleId.set(mod.id, parsed);

    const buildEntry = buildsByDir.get(mod.buildRoot)!;
    const buildId = buildEntry.id;

    const effectiveGroup = parsed.group ?? buildEntry.group;
    if (effectiveGroup && parsed.archivesName) {
      coordinateToModuleId.set(`${effectiveGroup}:${parsed.archivesName}`, mod.id);
    }

    if (parsed.bomVersion && buildEntry.bomVersion !== parsed.bomVersion) {
      buildEntry.bomVersion = parsed.bomVersion;
    }

    const javaTexts = await loadJavaTexts(root, mod.discoveredFiles.javaFiles);
    let entityCount = 0;
    let viewCount = 0;
    for (const text of javaTexts.values()) {
      if (/@(?:JmixEntity|Entity)\b/.test(text)) {
        entityCount += 1;
      }
      if (/@ViewController\b/.test(text)) {
        viewCount += 1;
      }
    }

    const hasBootApp = await hasSpringBootApplicationInModule(root, mod.directory);

    const role = inferRoleFromSignals({
      parsed,
      hasSpringBootApplication: hasBootApp,
      viewCount,
      coordinateDeps: parsed.coordinateDependencies,
    });

    const sizes = sizesFromDiscovered(mod.discoveredFiles, javaTexts, entityCount, viewCount);

    moduleResults.push({
      id: mod.id,
      buildId,
      name: mod.name,
      projectPath: mod.projectPath,
      directory: mod.directory,
      group: effectiveGroup,
      archivesName: parsed.archivesName,
      role,
      sizes,
    });
  }

  moduleResults.sort((a, b) => a.id.localeCompare(b.id));
  const builds = [...buildsByDir.values()].sort((a, b) => a.id.localeCompare(b.id));

  return {
    builds,
    modules: moduleResults,
    gradleModules,
    coordinateToModuleId,
    parsedByModuleId,
    buildVersions,
  };
}

export function resolveProjectDependencyTarget(
  fromModule: GradleModuleInfo,
  projectPath: string,
  gradleModules: GradleModuleInfo[],
): string | undefined {
  const buildSiblings = gradleModules.filter((m) => m.buildRoot === fromModule.buildRoot);
  const normalized = projectPath.startsWith(':') ? projectPath : `:${projectPath}`;
  for (const s of buildSiblings) {
    if (s.projectPath === normalized) {
      return s.id;
    }
  }
  return undefined;
}

export function resolveCoordinateDependency(
  coordinate: string,
  coordinateToModuleId: Map<string, string>,
): string | 'external' {
  const parts = coordinate.trim().split(':');
  if (parts.length < 2) {
    return 'external';
  }
  const key = `${parts[0]}:${parts[1]}`;
  return coordinateToModuleId.get(key) ?? 'external';
}

export function gradleDependsOnEdgesFromMetadata(
  gradleModules: GradleModuleInfo[],
  parsedByModuleId: Map<string, ParsedModuleBuildFile>,
  coordinateToModuleId: Map<string, string>,
): { from: string; to: string; evidence: { file: string; line: number; detail: string }[] }[] {
  const edges: { from: string; to: string; evidence: { file: string; line: number; detail: string }[] }[] =
    [];

  for (const mod of gradleModules) {
    const parsed = parsedByModuleId.get(mod.id);
    if (!parsed || !mod.buildFile) {
      continue;
    }
    const buildFile = mod.buildFile;

    for (const projectPath of parsed.projectDependencies) {
      const target = resolveProjectDependencyTarget(mod, projectPath, gradleModules);
      if (target && target !== mod.id) {
        edges.push({
          from: mod.id,
          to: target,
          evidence: [
            {
              file: buildFile,
              line: 1,
              detail: `project('${projectPath}')`,
            },
          ],
        });
      }
    }

    for (const coordinate of parsed.coordinateDependencies) {
      const parts = coordinate.split(':');
      if (parts.length < 2) {
        continue;
      }
      const key = `${parts[0]}:${parts[1]}`;
      const target = coordinateToModuleId.get(key);
      if (target && target !== mod.id) {
        edges.push({
          from: mod.id,
          to: target,
          evidence: [
            {
              file: buildFile,
              line: 1,
              detail: coordinate,
            },
          ],
        });
      }
    }
  }

  edges.sort((a, b) => `${a.from}|${a.to}`.localeCompare(`${b.from}|${b.to}`));
  return edges;
}

export { gradleProjectPathToModuleName, moduleNodeId };