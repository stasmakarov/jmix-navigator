import { readdir } from 'node:fs/promises';
import path from 'node:path';

import type {
  DataStoreFact,
  GradleModuleInfo,
  LiquibaseChangelogFact,
  ProjectFileFact,
  Provenance,
} from '../model/index.js';
import { dataStoreNodeId, projectFileNodeId } from '../model/index.js';
import { toRepoRelativePath } from './paths.js';
import { readTextFileOrNull } from './read-text.js';

const BUILD_SCRIPT_NAMES = new Set([
  'build.gradle',
  'build.gradle.kts',
  'settings.gradle',
  'settings.gradle.kts',
  'gradle.properties',
]);

const CONFIG_FILE_RE =
  /^application(-[a-zA-Z0-9._-]+)?\.(properties|ya?ml)$/i;

function isDockerDeploymentFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith('dockerfile') || /^docker-compose.*\.ya?ml$/i.test(name)
  );
}

/** Files collected under `deploy/**` and `k8s/**` (manifests, units, related Docker files). */
function isDeployTreeDeploymentFileName(name: string): boolean {
  if (isDockerDeploymentFileName(name)) {
    return true;
  }
  const lower = name.toLowerCase();
  if (lower.endsWith('.service')) {
    return true;
  }
  if (/\.ya?ml$/i.test(name)) {
    return true;
  }
  return false;
}

function pushDeploymentFile(
  out: ProjectFileFact[],
  seen: Set<string>,
  repoRel: string,
  moduleId: string,
): void {
  if (seen.has(repoRel)) {
    return;
  }
  seen.add(repoRel);
  out.push({
    id: projectFileNodeId(repoRel),
    path: repoRel,
    moduleId,
    provenance: provenanceFile(repoRel),
  });
}

const ADDITIONAL_STORES_RE = /^jmix\.core\.additional-stores\s*=\s*(.+)\s*$/m;
function provenanceFile(repoPath: string): Provenance {
  return { file: repoPath, line: 1, confidence: 'explicit' };
}

function moduleIdForPath(repoPath: string, modules: GradleModuleInfo[]): string {
  let best: GradleModuleInfo | undefined;
  const normalized = repoPath.replace(/\\/g, '/');
  for (const mod of modules) {
    const dir = mod.directory === '.' ? '' : `${mod.directory.replace(/\\/g, '/')}/`;
    const modDir = mod.directory === '.' ? '.' : mod.directory.replace(/\\/g, '/');
    if (normalized === modDir || (dir && normalized.startsWith(dir))) {
      if (!best || mod.directory.length > best.directory.length) {
        best = mod;
      }
    }
  }
  return best?.id ?? 'module:root';
}

async function pathExists(abs: string): Promise<boolean> {
  try {
    await readdir(abs);
    return true;
  } catch {
    try {
      const text = await readTextFileOrNull(abs);
      return text !== null;
    } catch {
      return false;
    }
  }
}

async function walkDeployment(
  absDir: string,
  workspaceRoot: string,
  moduleId: string,
  out: ProjectFileFact[],
  seen: Set<string>,
): Promise<void> {
  let entries;
  try {
    entries = await readdir(absDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) {
      continue;
    }
    const abs = path.join(absDir, entry.name);
    const repoRel = toRepoRelativePath(abs, workspaceRoot);
    if (entry.isFile()) {
      if (isDeployTreeDeploymentFileName(entry.name)) {
        pushDeploymentFile(out, seen, repoRel, moduleId);
      }
    } else if (entry.isDirectory()) {
      await walkDeployment(abs, workspaceRoot, moduleId, out, seen);
    }
  }
}

function extractThemeGroup(repoPath: string): string | undefined {
  const posix = repoPath.replace(/\\/g, '/');
  const patterns = [
    /(?:src\/main\/frontend\/themes|frontend\/themes|src\/main\/resources\/META-INF\/resources\/themes)\/([^/]+)\//,
  ];
  for (const re of patterns) {
    const m = posix.match(re);
    if (m?.[1]) {
      return m[1];
    }
  }
  return undefined;
}

async function walkThemeCss(
  absDir: string,
  workspaceRoot: string,
  moduleId: string,
  out: ProjectFileFact[],
): Promise<void> {
  let entries;
  try {
    entries = await readdir(absDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') {
      continue;
    }
    const abs = path.join(absDir, entry.name);
    if (entry.isDirectory()) {
      await walkThemeCss(abs, workspaceRoot, moduleId, out);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith('.css') && !lower.endsWith('.scss')) {
      continue;
    }
    const repoRel = toRepoRelativePath(abs, workspaceRoot);
    out.push({
      id: projectFileNodeId(repoRel),
      path: repoRel,
      moduleId,
      group: extractThemeGroup(repoRel),
      provenance: provenanceFile(repoRel),
    });
  }
}

const THEME_ROOT_SUFFIXES = [
  'src/main/frontend/themes',
  'frontend/themes',
  'src/main/resources/META-INF/resources/themes',
];

export async function collectBuildScripts(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
  buildFiles: string[],
): Promise<ProjectFileFact[]> {
  const root = path.resolve(workspaceRoot);
  const out: ProjectFileFact[] = [];
  const seen = new Set<string>();

  const push = (repoRel: string): void => {
    const base = path.posix.basename(repoRel.replace(/\\/g, '/'));
    if (!BUILD_SCRIPT_NAMES.has(base)) {
      return;
    }
    if (seen.has(repoRel)) {
      return;
    }
    seen.add(repoRel);
    out.push({
      id: projectFileNodeId(repoRel),
      path: repoRel,
      moduleId: moduleIdForPath(repoRel, modules),
      provenance: provenanceFile(repoRel),
    });
  };

  for (const rel of buildFiles) {
    push(rel);
  }
  for (const mod of modules) {
    if (mod.buildFile) {
      push(mod.buildFile);
    }
    const dir = mod.directory === '.' ? root : path.join(root, mod.directory);
    for (const name of BUILD_SCRIPT_NAMES) {
      const abs = path.join(dir, name);
      if (await pathExists(abs)) {
        push(toRepoRelativePath(abs, root));
      }
    }
  }

  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export async function collectConfigurationFiles(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<ProjectFileFact[]> {
  const root = path.resolve(workspaceRoot);
  const out: ProjectFileFact[] = [];
  const seen = new Set<string>();

  const push = (repoRel: string, moduleId: string): void => {
    if (seen.has(repoRel)) {
      return;
    }
    seen.add(repoRel);
    out.push({
      id: projectFileNodeId(repoRel),
      path: repoRel,
      moduleId,
      provenance: provenanceFile(repoRel),
    });
  };

  const resourceDirs = new Set<string>(['src/main/resources']);
  for (const mod of modules) {
    resourceDirs.add(
      mod.directory === '.'
        ? 'src/main/resources'
        : `${mod.directory}/src/main/resources`,
    );
  }

  for (const dir of resourceDirs) {
    const absDir = path.join(root, dir);
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch {
      continue;
    }
    const moduleId = moduleIdForPath(dir, modules);
    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      if (CONFIG_FILE_RE.test(entry.name)) {
        push(toRepoRelativePath(path.join(absDir, entry.name), root), moduleId);
      }
    }
  }

  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export async function collectStyleFiles(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<ProjectFileFact[]> {
  const root = path.resolve(workspaceRoot);
  const out: ProjectFileFact[] = [];

  for (const mod of modules) {
    const moduleId = mod.id;
    const base =
      mod.directory === '.' ? root : path.join(root, mod.directory);
    for (const suffix of THEME_ROOT_SUFFIXES) {
      await walkThemeCss(path.join(base, suffix), root, moduleId, out);
    }
  }

  const byId = new Map(out.map((f) => [f.id, f]));
  return [...byId.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export async function collectDeploymentFiles(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<ProjectFileFact[]> {
  const root = path.resolve(workspaceRoot);
  const out: ProjectFileFact[] = [];
  const seen = new Set<string>();
  const roots = new Set<string>();

  roots.add(root);
  for (const mod of modules) {
    roots.add(mod.directory === '.' ? root : path.join(root, mod.directory));
  }

  for (const base of roots) {
    const moduleId = moduleIdForPath(
      toRepoRelativePath(base, root),
      modules,
    );
    let entries;
    try {
      entries = await readdir(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile() && !entry.isDirectory()) {
        continue;
      }
      const abs = path.join(base, entry.name);
      if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (isDockerDeploymentFileName(entry.name) || lower.endsWith('.service')) {
          pushDeploymentFile(out, seen, toRepoRelativePath(abs, root), moduleId);
        }
      } else if (entry.name === 'k8s' || entry.name === 'deploy') {
        await walkDeployment(abs, root, moduleId, out, seen);
      }
    }
  }

  return [...out].sort((a, b) => a.path.localeCompare(b.path));
}

export async function collectDataStores(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
  liquibaseChangelogs: LiquibaseChangelogFact[],
): Promise<DataStoreFact[]> {
  const root = path.resolve(workspaceRoot);
  const storeNames = new Set<string>(['main']);
  const mainChangelog = liquibaseChangelogs.find((c) =>
    /changelog/i.test(c.file) && /\/liquibase\//.test(c.file.replace(/\\/g, '/')),
  ) ?? liquibaseChangelogs.find((c) => /changelog\.xml$/i.test(c.file));

  const resourceDirs = ['src/main/resources'];
  for (const mod of modules) {
    if (mod.directory !== '.') {
      resourceDirs.push(`${mod.directory}/src/main/resources`);
    }
  }

  for (const dir of resourceDirs) {
    const absDir = path.join(root, dir);
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      if (!CONFIG_FILE_RE.test(entry.name)) {
        continue;
      }
      const abs = path.join(absDir, entry.name);
      const content = await readTextFileOrNull(abs);
      if (content === null) {
        continue;
      }
      const addHit = content.match(ADDITIONAL_STORES_RE);
      if (addHit?.[1]) {
        for (const part of addHit[1].split(/[,;]/)) {
          const name = part.trim();
          if (name) {
            storeNames.add(name);
          }
        }
      }
      for (const line of content.split('\n')) {
        const urlMatch = line.match(/^([a-zA-Z0-9_-]+)\.datasource\.url\s*=/);
        if (urlMatch?.[1] && urlMatch[1] !== 'spring') {
          storeNames.add(urlMatch[1]);
        }
      }
    }
  }

  const stores: DataStoreFact[] = [...storeNames].sort().map((name) => ({
    id: dataStoreNodeId(name),
    name,
    displayName: name === 'main' ? 'Main Data Store' : titleStore(name),
    liquibaseChangelogId: name === 'main' ? mainChangelog?.id : undefined,
    moduleId: mainChangelog?.moduleId,
    provenance: mainChangelog?.provenance ?? {
      file: '',
      line: 1,
      confidence: 'derived',
    },
  }));

  return stores;
}

function titleStore(name: string): string {
  return name
    .split(/[-_]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export function mergeConfigurationFiles(
  fromDisk: ProjectFileFact[],
  fromJava: ProjectFileFact[],
): ProjectFileFact[] {
  const byPath = new Map<string, ProjectFileFact>();
  for (const f of [...fromDisk, ...fromJava]) {
    if (!byPath.has(f.path)) {
      byPath.set(f.path, f);
    }
  }
  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}