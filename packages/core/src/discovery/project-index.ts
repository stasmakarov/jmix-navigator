import path from 'node:path';

import type { GradleModuleInfo, ProjectScanResult } from '../model/index.js';
import { readTextFileOrNull } from './read-text.js';
import { assembleProject } from './assemble-project.js';
import { discoverGradleModules } from './gradle-modules.js';
import { discoverModuleSourceFiles } from './file-discovery.js';
import { detectJmixProject } from './jmix-detector.js';
import {
  aggregateScansFromCache,
  buildViewScanFromCache,
  parseFileContent,
  type FileParseEntry,
} from './file-parse-cache.js';
import { toRepoRelativePath } from './paths.js';

function isFullRescanPath(repoRel: string): boolean {
  const base = path.posix.basename(repoRel.replace(/\\/g, '/'));
  if (base === 'settings.gradle' || base === 'settings.gradle.kts') {
    return true;
  }
  if (base === 'build.gradle' || base === 'build.gradle.kts') {
    return true;
  }
  if (base === 'application.properties' || base === 'gradle.properties') {
    return true;
  }
  if (/^application(-.*)?\.properties$/i.test(base)) {
    return true;
  }
  if (/^application(-.*)?\.ya?ml$/i.test(base)) {
    return true;
  }
  if (base.startsWith('Dockerfile') || /^docker-compose/i.test(base)) {
    return true;
  }
  if (/\.(css|scss)$/i.test(base)) {
    return true;
  }
  return false;
}

function sortedInsert(list: string[], value: string): void {
  if (list.includes(value)) {
    return;
  }
  list.push(value);
  list.sort((a, b) => a.localeCompare(b));
}

function classifyDiscoveredPath(repoRel: string, files: GradleModuleInfo['discoveredFiles']): void {
  const posix = repoRel.replace(/\\/g, '/').toLowerCase();
  if (posix.endsWith('.java') && posix.includes('src/main/java/')) {
    sortedInsert(files.javaFiles, repoRel);
    return;
  }
  if (posix.endsWith('.properties') && /src\/main\/resources\/.*messages[^/]*\.properties$/.test(posix)) {
    sortedInsert(files.messageBundles, repoRel);
    return;
  }
  if (posix.endsWith('.xml') && posix.includes('src/main/resources/')) {
    sortedInsert(files.xmlResources, repoRel);
    if (/\/liquibase\//.test(posix) || /changelog/i.test(path.posix.basename(posix))) {
      sortedInsert(files.liquibaseFiles, repoRel);
      return;
    }
    if (/\/menu\.xml$/.test(posix) || path.posix.basename(posix) === 'menu.xml') {
      sortedInsert(files.menuXmlFiles, repoRel);
      return;
    }
    sortedInsert(files.viewXmlFiles, repoRel);
  }
}

export class ProjectIndex {
  private workspaceRoot = '';
  private modules: GradleModuleInfo[] = [];
  private jmix: ProjectScanResult['jmix'] = { isJmixProject: false, provenance: [] };
  private gradleGaps: ProjectScanResult['gaps'] = [];
  private buildFiles: string[] = [];
  private readonly fileCache = new Map<string, FileParseEntry>();
  private result: ProjectScanResult | undefined;

  async initialize(workspaceRoot: string): Promise<ProjectScanResult> {
    this.workspaceRoot = path.resolve(workspaceRoot);
    await this.fullDiscoveryAndCache();
    this.result = await this.reassemble();
    return this.result;
  }

  getResult(): ProjectScanResult {
    if (!this.result) {
      throw new Error('ProjectIndex is not initialized; call initialize() first');
    }
    return this.result;
  }

  async refresh(): Promise<ProjectScanResult> {
    await this.fullDiscoveryAndCache();
    this.result = await this.reassemble();
    return this.result;
  }

  async updateFile(absOrRelPath: string): Promise<ProjectScanResult> {
    const repoRel = this.toRepoPath(absOrRelPath);
    if (isFullRescanPath(repoRel)) {
      return this.refresh();
    }
    await this.ensureInitialized();
    const module = this.findModuleForPath(repoRel);
    if (module) {
      classifyDiscoveredPath(repoRel, module.discoveredFiles);
    }
    await this.cacheFile(repoRel, module?.id);
    this.result = await this.reassemble();
    return this.result;
  }

  async removeFile(absOrRelPath: string): Promise<ProjectScanResult> {
    const repoRel = this.toRepoPath(absOrRelPath);
    if (isFullRescanPath(repoRel)) {
      return this.refresh();
    }
    await this.ensureInitialized();
    this.fileCache.delete(repoRel);
    for (const mod of this.modules) {
      const df = mod.discoveredFiles;
      for (const list of [
        df.javaFiles,
        df.xmlResources,
        df.viewXmlFiles,
        df.liquibaseFiles,
        df.messageBundles,
        df.menuXmlFiles,
      ]) {
        const idx = list.indexOf(repoRel);
        if (idx >= 0) {
          list.splice(idx, 1);
        }
      }
    }
    this.result = await this.reassemble();
    return this.result;
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.result) {
      await this.initialize(this.workspaceRoot);
    }
  }

  private toRepoPath(absOrRelPath: string): string {
    const resolved = path.isAbsolute(absOrRelPath)
      ? absOrRelPath
      : path.join(this.workspaceRoot, absOrRelPath);
    return toRepoRelativePath(resolved, this.workspaceRoot);
  }

  private findModuleForPath(repoRel: string): GradleModuleInfo | undefined {
    let best: GradleModuleInfo | undefined;
    for (const mod of this.modules) {
      const dir = mod.directory === '.' ? '' : `${mod.directory}/`;
      if (repoRel === mod.directory || repoRel.startsWith(dir)) {
        if (!best || mod.directory.length > best.directory.length) {
          best = mod;
        }
      }
    }
    return best;
  }

  private async fullDiscoveryAndCache(): Promise<void> {
    const { modules, buildFiles, gaps } = await discoverGradleModules(this.workspaceRoot);
    this.modules = modules;
    this.gradleGaps = gaps;
    this.buildFiles = buildFiles;
    this.jmix = await detectJmixProject(this.workspaceRoot, buildFiles);
    this.fileCache.clear();

    for (const mod of modules) {
      mod.discoveredFiles = await discoverModuleSourceFiles(
        this.workspaceRoot,
        mod.directory,
        mod.sourceDiscoveryExcludes ?? [],
      );
      const allPaths = [
        ...mod.discoveredFiles.javaFiles,
        ...mod.discoveredFiles.viewXmlFiles,
        ...mod.discoveredFiles.liquibaseFiles,
        ...mod.discoveredFiles.messageBundles,
        ...mod.discoveredFiles.menuXmlFiles,
      ];
      for (const rel of allPaths) {
        await this.cacheFile(rel, mod.id);
      }
    }
  }

  private discoveredXmlIndex(): {
    viewXml: Set<string>;
    xmlResources: Set<string>;
  } {
    const viewXml = new Set<string>();
    const xmlResources = new Set<string>();
    for (const mod of this.modules) {
      for (const p of mod.discoveredFiles.viewXmlFiles) {
        viewXml.add(p);
      }
      for (const p of mod.discoveredFiles.xmlResources) {
        xmlResources.add(p);
      }
    }
    return { viewXml, xmlResources };
  }

  private async cacheFile(repoRel: string, moduleId?: string): Promise<void> {
    const mod = moduleId
      ? this.modules.find((m) => m.id === moduleId) ?? this.findModuleForPath(repoRel)
      : this.findModuleForPath(repoRel);
    const modId = mod?.id ?? 'module:root';
    const { viewXml, xmlResources } = this.discoveredXmlIndex();
    const abs = path.join(this.workspaceRoot, repoRel);
    const text = await readTextFileOrNull(abs);
    this.fileCache.set(
      repoRel,
      parseFileContent(
        repoRel,
        modId,
        text,
        mod?.directory ?? '.',
        viewXml,
        xmlResources,
      ),
    );
  }

  private async reassemble(): Promise<ProjectScanResult> {
    const {
      javaScan,
      liquibaseScan,
      messageScan,
      menuScan,
      viewParseByPath,
      extraGaps,
    } = aggregateScansFromCache(this.modules, this.fileCache);

    const viewParseGaps = extraGaps.filter((g) => g.path && isViewXmlPath(g.path));
    const viewScan = buildViewScanFromCache(
      this.modules,
      javaScan.views,
      viewParseByPath,
      viewParseGaps,
    );

    return assembleProject({
      workspaceRoot: this.workspaceRoot,
      modules: this.modules,
      jmix: this.jmix,
      gradleGaps: this.gradleGaps,
      buildFiles: this.buildFiles,
      javaScan,
      viewScan,
      liquibaseScan,
      messageScan,
      menuScan,
      viewParseByPath,
      extraGaps: extraGaps.filter((g) => !g.path || !isViewXmlPath(g.path)),
    });
  }
}

function isViewXmlPath(repoRel: string): boolean {
  return repoRel.replace(/\\/g, '/').toLowerCase().includes('/view/') || repoRel.endsWith('-view.xml');
}

export async function createProjectSession(workspaceRoot: string): Promise<ProjectIndex> {
  const index = new ProjectIndex();
  await index.initialize(workspaceRoot);
  return index;
}