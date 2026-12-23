import type { GradleModuleInfo } from '../model/index.js';

/** Workspace-relative POSIX path without leading `/` or `./`. */
export function normalizeWorkspaceRelativePath(repoRelative: string): string {
  let posix = repoRelative.replace(/\\/g, '/').replace(/^\.\//, '');
  while (posix.startsWith('/')) {
    posix = posix.slice(1);
  }
  return posix;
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