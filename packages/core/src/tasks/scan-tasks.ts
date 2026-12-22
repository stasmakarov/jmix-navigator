import fs from 'node:fs';
import path from 'node:path';

import { loadCursorIgnoreRules } from '../context/cursorignore.js';
import { toPosixPath } from '../discovery/paths.js';
import {
  isIgnoredPathChain,
  isStrictlyInsideDirectory,
  listDirNames,
  readUtf8File,
  realpathIfExists,
  resolveConfinedRealPath,
  resolveWorkspaceRoot,
  toSafeWorkspaceRelative,
} from '../skills/safe-fs.js';
import { computeTaskStatus, leastAdvancedStatus } from './compute-status.js';
import { createNodeGitFactsProvider } from './git-facts.js';
import { parseTaskMarkdown } from './parse-task.js';
import type {
  GitFactsProvider,
  ScanTasksOptions,
  ScanTasksResult,
  TaskChainSummary,
  TaskRecord,
  TaskTailEntry,
} from './types.js';

function normalizeTasksRelativeFile(file: string): string | null {
  const trimmed = file.trim();
  if (!trimmed || trimmed.includes('\0')) {
    return null;
  }
  if (path.isAbsolute(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed)) {
    return null;
  }
  const posix = toPosixPath(trimmed).replace(/^\.\//, '');
  if (!posix || posix.startsWith('/') || posix.includes('../') || posix === '..') {
    return null;
  }
  const parts = posix.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    return null;
  }
  return posix;
}

function listTaskMarkdownFiles(
  workspaceReal: string,
  tasksDirRel: string,
  tasksDirReal: string,
  rules: ReturnType<typeof loadCursorIgnoreRules>,
): string[] {
  const tasksDirAbs = path.join(workspaceReal, tasksDirRel);
  const files: string[] = [];
  const visitedDirs = new Set<string>();

  const walk = (logicalDirAbs: string, logicalRelPrefix: string): void => {
    const dirReal = realpathIfExists(logicalDirAbs);
    if (!dirReal || visitedDirs.has(dirReal)) {
      return;
    }
    if (!isStrictlyInsideDirectory(dirReal, tasksDirReal) && dirReal !== tasksDirReal) {
      return;
    }
    visitedDirs.add(dirReal);

    for (const name of listDirNames(logicalDirAbs)) {
      if (name.startsWith('.')) {
        continue;
      }
      const childLogicalAbs = path.join(logicalDirAbs, name);
      const childLogicalRel = logicalRelPrefix ? `${logicalRelPrefix}/${name}` : name;
      const real = resolveConfinedRealPath(childLogicalAbs, tasksDirReal, workspaceReal);
      if (!real) {
        continue;
      }
      const tasksRelFromWorkspace = `${tasksDirRel}/${childLogicalRel}`;
      if (isIgnoredPathChain(tasksDirAbs, childLogicalRel, workspaceReal, rules)) {
        continue;
      }

      let stat: fs.Stats;
      try {
        stat = fs.statSync(real);
      } catch {
        continue;
      }

      if (stat.isDirectory()) {
        if (!isStrictlyInsideDirectory(real, tasksDirReal)) {
          continue;
        }
        walk(childLogicalAbs, childLogicalRel);
        continue;
      }

      if (!stat.isFile() || !name.endsWith('.md')) {
        continue;
      }
      if (!isStrictlyInsideDirectory(real, tasksDirReal)) {
        continue;
      }
      files.push(tasksRelFromWorkspace);
    }
  };

  walk(tasksDirAbs, '');
  files.sort((a, b) => a.localeCompare(b));
  return files;
}

function resolveParentFile(
  parentRef: string | undefined,
  tasksByBaseName: Map<string, string>,
  tasksByRel: Set<string>,
): string | null {
  if (!parentRef) {
    return null;
  }
  const normalized = normalizeTasksRelativeFile(parentRef);
  if (!normalized) {
    return null;
  }
  if (tasksByRel.has(normalized)) {
    return normalized;
  }
  const base = path.posix.basename(normalized);
  return tasksByBaseName.get(base) ?? null;
}

/**
 * Resolve the canonical chain root for `file`, collapsing parent cycles to one
 * deterministic root (lexicographically smallest file in the cycle).
 */
function resolveChainRoot(file: string, parentOf: Map<string, string | null>): string {
  const trail: string[] = [];
  const indexInTrail = new Map<string, number>();
  let current: string | null = file;
  while (current) {
    const cycleStart = indexInTrail.get(current);
    if (cycleStart !== undefined) {
      const cycle = trail.slice(cycleStart);
      return [...cycle].sort((a, b) => a.localeCompare(b))[0]!;
    }
    indexInTrail.set(current, trail.length);
    trail.push(current);
    current = parentOf.get(current) ?? null;
  }
  return trail[trail.length - 1]!;
}

function orderChainFiles(root: string, records: TaskRecord[]): string[] {
  const byParent = new Map<string, string[]>();
  for (const task of records) {
    if (!task.parent) {
      continue;
    }
    const siblings = byParent.get(task.parent) ?? [];
    siblings.push(task.file);
    byParent.set(task.parent, siblings);
  }
  for (const [, list] of byParent) {
    list.sort((a, b) => a.localeCompare(b));
  }

  const ordered: string[] = [];
  const queue = [root];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    ordered.push(current);
    const children = byParent.get(current) ?? [];
    for (const child of children) {
      if (!seen.has(child)) {
        queue.push(child);
      }
    }
  }

  for (const task of records) {
    if (!seen.has(task.file)) {
      ordered.push(task.file);
    }
  }
  return ordered;
}

export function scanTasks(
  workspaceRoot: string,
  options: ScanTasksOptions = {},
): ScanTasksResult {
  const workspaceReal = resolveWorkspaceRoot(workspaceRoot);
  const tasksDir = options.tasksDir ?? 'cursor';
  const tasksDirRel = toPosixPath(tasksDir).replace(/^\.\//, '').replace(/\/+$/, '');
  const tasksDirAbs = path.join(workspaceReal, tasksDirRel);
  const tasksDirReal = realpathIfExists(tasksDirAbs);

  const rules = loadCursorIgnoreRules(workspaceReal);
  const git: GitFactsProvider = options.git ?? createNodeGitFactsProvider(workspaceReal);

  if (!tasksDirReal) {
    return { tasksDir: tasksDirRel, tasks: [], chains: [], tails: [] };
  }

  const relativeFiles = listTaskMarkdownFiles(workspaceReal, tasksDirRel, tasksDirReal, rules);
  const tasksByRel = new Set(relativeFiles);
  const tasksByBaseName = new Map<string, string>();
  for (const file of relativeFiles) {
    tasksByBaseName.set(path.posix.basename(file), file);
  }

  const parsed = relativeFiles.map((relativeFile) => {
    const abs = path.join(workspaceReal, relativeFile);
    const real = resolveConfinedRealPath(abs, tasksDirReal, workspaceReal);
    const raw = real ? readUtf8File(real) : null;
    if (!raw) {
      return null;
    }
    const doc = parseTaskMarkdown(relativeFile, raw);
    return doc;
  }).filter((doc): doc is NonNullable<typeof doc> => doc !== null);

  const parentOf = new Map<string, string | null>();
  for (const doc of parsed) {
    const parent = resolveParentFile(doc.frontmatter.parent, tasksByBaseName, tasksByRel);
    parentOf.set(doc.relativeFile, parent);
  }

  const tasks: TaskRecord[] = parsed.map((doc) => {
    const branch = doc.branch ?? null;
    const gitFacts = branch ? git.getBranchFacts(branch, doc.frontmatter.base) : null;
    const status = computeTaskStatus(doc.frontmatter, doc.branch, doc.outcome, gitFacts);
    const parent = parentOf.get(doc.relativeFile) ?? null;
    const chainRoot = resolveChainRoot(doc.relativeFile, parentOf);
    return {
      file: doc.relativeFile,
      title: doc.title,
      branch,
      base: doc.frontmatter.base ?? null,
      parent,
      status,
      outcome: doc.outcome,
      git: gitFacts,
      openTailCount: doc.outcome.openTails.length,
      chainRoot,
    };
  });

  const byRoot = new Map<string, TaskRecord[]>();
  for (const task of tasks) {
    const group = byRoot.get(task.chainRoot) ?? [];
    group.push(task);
    byRoot.set(task.chainRoot, group);
  }

  const chains: TaskChainSummary[] = [];
  for (const [rootFile, members] of byRoot) {
    const files = orderChainFiles(rootFile, members);
    chains.push({
      rootFile,
      files,
      count: files.length,
      status: leastAdvancedStatus(members.map((m) => m.status)),
    });
  }
  chains.sort((a, b) => a.rootFile.localeCompare(b.rootFile));

  const tails: TaskTailEntry[] = [];
  for (const task of tasks) {
    for (const tail of task.outcome.openTails) {
      tails.push({
        file: task.file,
        title: task.title,
        branch: task.branch,
        line: tail.line,
        text: tail.text,
      });
    }
  }

  return { tasksDir: tasksDirRel, tasks, chains, tails };
}

export function getTaskByFile(
  workspaceRoot: string,
  relativeFile: string,
  options: ScanTasksOptions = {},
): TaskRecord | null {
  const tasksDir = options.tasksDir ?? 'cursor';
  const resolved =
    resolveTaskRelativeFile(workspaceRoot, relativeFile, tasksDir) ??
    normalizeTasksRelativeFile(relativeFile);
  if (!resolved) {
    return null;
  }
  const result = scanTasks(workspaceRoot, options);
  return result.tasks.find((t) => t.file === resolved) ?? null;
}

/** Resolve workspace-relative POSIX path for a task file under `tasksDir`. */
export function resolveTaskRelativeFile(
  workspaceRoot: string,
  fileArg: string,
  tasksDir = 'cursor',
): string | null {
  const normalized = normalizeTasksRelativeFile(fileArg);
  if (!normalized) {
    return null;
  }
  const tasksDirRel = toPosixPath(tasksDir).replace(/^\.\//, '').replace(/\/+$/, '');
  if (normalized.startsWith(`${tasksDirRel}/`)) {
    return normalized;
  }
  const combined = `${tasksDirRel}/${normalized}`;
  const workspaceReal = resolveWorkspaceRoot(workspaceRoot);
  const abs = path.join(workspaceReal, combined);
  const rel = toSafeWorkspaceRelative(abs, workspaceReal);
  return rel;
}