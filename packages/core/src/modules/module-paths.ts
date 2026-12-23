import type { GradleModuleInfo } from '../model/index.js';

/** Workspace-relative POSIX path without leading `/` or `./`. */
export function normalizeWorkspaceRelativePath(repoRelative: string): string {
  let posix = repoRelative.replace(/\\/g, '/').replace(/^\.\//, '');
  while (posix.startsWith('/')) {
    posix = posix.slice(1);
  }
  return posix;
}

/** Matches repo-relative `src/main/...` at workspace root or under a module directory. */
export const PRODUCTION_MAIN_SOURCE_RE = /(?:^|\/)src\/main\//i;

/** Matches repo-relative `src/test/...` at workspace root or under a module directory. */
export const TEST_MAIN_SOURCE_RE = /(?:^|\/)src\/test\//i;

export function isProductionMainSourcePath(repoRelative: string): boolean {
  const posix = normalizeWorkspaceRelativePath(repoRelative);
  if (TEST_MAIN_SOURCE_RE.test(posix)) {
    return false;
  }
  return PRODUCTION_MAIN_SOURCE_RE.test(posix);
}

export function normalizeBuildDir(repoRelative: string): string {
  const posix = normalizeWorkspaceRelativePath(repoRelative);
  if (!posix) {
    return '.';
  }
  return posix;
}

export function buildGradleFileForDir(buildDir: string): string {
  return buildDir === '.' ? 'build.gradle' : `${buildDir}/build.gradle`;
}

/** Match a repo-relative file path to the owning Gradle module (longest directory prefix). */
export function moduleIdForPath(file: string, modules: GradleModuleInfo[]): string | undefined {
  const posix = normalizeWorkspaceRelativePath(file);
  let best: { id: string; len: number } | undefined;
  for (const mod of modules) {
    const dir = normalizeBuildDir(mod.directory);
    if (posix === dir || posix.startsWith(`${dir}/`)) {
      const len = dir.length;
      if (!best || len > best.len) {
        best = { id: mod.id, len };
      }
    }
  }
  return best?.id;
}