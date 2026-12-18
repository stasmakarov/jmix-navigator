import type { GradleModuleInfo } from '../model/index.js';

/** Repo-relative POSIX path → owning Gradle module id (longest `directory` prefix match). */
export function moduleIdForRepoPath(repoPath: string, modules: GradleModuleInfo[]): string {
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

export function moduleNameForId(
  moduleId: string,
  modules: GradleModuleInfo[],
): string | undefined {
  return modules.find((m) => m.id === moduleId)?.name;
}