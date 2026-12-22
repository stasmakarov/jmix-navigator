import path from 'node:path';

export type TasksDirPathResult =
  | { ok: true; tasksDirRel: string; relPath: string }
  | { ok: false; error: string };

function normalizeTasksDirSetting(tasksDir: string): string | null {
  const trimmed = tasksDir.trim();
  if (!trimmed) {
    return null;
  }
  const posix = trimmed.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  if (!posix || posix.startsWith('/') || /^[a-zA-Z]:[/\\]/.test(trimmed)) {
    return null;
  }
  const parts = posix.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    return null;
  }
  return posix;
}

function isPathInsideRoot(resolvedPath: string, workspaceRoot: string): boolean {
  const root = path.resolve(workspaceRoot);
  const target = path.resolve(resolvedPath);
  if (target === root) {
    return true;
  }
  const rel = path.relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Validates `jmixNavigator.tasks.dir` and a task file name resolve under the workspace root.
 */
export function resolveContainedTaskFilePath(
  workspaceRoot: string,
  tasksDirSetting: string,
  fileName: string,
): TasksDirPathResult {
  const tasksDirRel = normalizeTasksDirSetting(tasksDirSetting);
  if (!tasksDirRel) {
    return {
      ok: false,
      error:
        'Invalid jmixNavigator.tasks.dir: use a workspace-relative path without ".." or absolute locations.',
    };
  }
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? '';
  if (!base || base.includes('..') || base.startsWith('/')) {
    return { ok: false, error: 'Invalid task file name.' };
  }
  const relPath = `${tasksDirRel}/${base}`;
  const root = path.resolve(workspaceRoot);
  const tasksAbs = path.resolve(root, tasksDirRel);
  const fileAbs = path.resolve(root, relPath);
  if (!isPathInsideRoot(tasksAbs, root) || !isPathInsideRoot(fileAbs, root)) {
    return {
      ok: false,
      error:
        'Tasks directory must resolve inside the workspace folder. Check jmixNavigator.tasks.dir.',
    };
  }
  const relFromTasks = path.relative(tasksAbs, fileAbs);
  if (relFromTasks.startsWith('..') || path.isAbsolute(relFromTasks)) {
    return { ok: false, error: 'Task file path must stay inside the configured tasks directory.' };
  }
  return { ok: true, tasksDirRel, relPath };
}