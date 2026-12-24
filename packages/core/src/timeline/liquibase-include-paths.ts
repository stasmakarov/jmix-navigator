import fs from 'node:fs';
import path from 'node:path';

import type { ProjectScanResult } from '../model/index.js';

/** Repo-relative POSIX `src/main/resources` directories for each Gradle module. */
export function collectModuleResourceRoots(model: ProjectScanResult): string[] {
  const roots = new Set<string>();
  for (const mod of model.modules) {
    const dir = mod.directory.replace(/\\/g, '/');
    const prefix = dir === '.' ? '' : dir;
    const rel = prefix ? `${prefix}/src/main/resources` : 'src/main/resources';
    roots.add(rel.replace(/\/+/g, '/'));
  }
  if (roots.size === 0) {
    roots.add('src/main/resources');
  }
  return [...roots].sort((a, b) => a.localeCompare(b));
}

function normalizeIncludeRaw(rawPath: string): string {
  return rawPath.trim().replace(/\\/g, '/');
}

/** Classpath-absolute Liquibase paths start with `/` (Jmix resource path, not filesystem root). */
export function isClasspathAbsoluteInclude(rawPath: string): boolean {
  return normalizeIncludeRaw(rawPath).startsWith('/');
}

export function buildIncludePathCandidates(
  rawPath: string,
  changelogFile: string,
  relativeToChangelogFile: boolean,
  resourceRoots: string[],
): string[] {
  const normalized = normalizeIncludeRaw(rawPath);
  const changelog = changelogFile.replace(/\\/g, '/');
  const candidates: string[] = [];

  if (relativeToChangelogFile) {
    candidates.push(path.posix.normalize(path.posix.join(path.posix.dirname(changelog), normalized)));
    return [...new Set(candidates)];
  }

  const withoutLeading = normalized.replace(/^\/+/, '');
  if (isClasspathAbsoluteInclude(normalized)) {
    for (const root of resourceRoots) {
      candidates.push(path.posix.normalize(path.posix.join(root, withoutLeading)));
    }
  }
  candidates.push(path.posix.normalize(withoutLeading));
  return [...new Set(candidates)];
}

export function ensureInsideWorkspace(
  workspaceRoot: string,
  repoRelativePath: string,
): { ok: true; canonical: string } | { ok: false } {
  const root = path.resolve(workspaceRoot);
  const rel = repoRelativePath.replace(/\\/g, '/');
  const abs = path.resolve(root, rel);
  let realAbs: string;
  let realRoot: string;
  try {
    realAbs = fs.realpathSync(abs, { encoding: 'utf8' });
    realRoot = fs.realpathSync(root, { encoding: 'utf8' });
  } catch {
    return { ok: false };
  }
  if (realAbs === realRoot || realAbs.startsWith(`${realRoot}${path.sep}`)) {
    return { ok: true, canonical: rel };
  }
  return { ok: false };
}