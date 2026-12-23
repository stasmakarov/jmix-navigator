import { lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { isRealPathInsideWorkspace } from '@jmix-navigator/core';

export class SafeWriteRefusedError extends Error {
  readonly name = 'SafeWriteRefusedError';
}

/**
 * Refuse writes when an existing path segment or target is a symlink, or resolves outside the workspace.
 * Only inspects existing segments with `lstat` (does not follow symlinks).
 */
export function assertSafeWorkspaceWritePath(
  workspaceRoot: string,
  relativePosixPath: string,
): string {
  const root = path.resolve(workspaceRoot);
  const rel = relativePosixPath.replace(/\\/g, '/');
  const parts = rel.split('/').filter(Boolean);
  if (parts.length === 0) {
    throw new SafeWriteRefusedError('refusing empty write path');
  }

  let current = root;
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]!);
    try {
      const st = lstatSync(current);
      if (st.isSymbolicLink()) {
        throw new SafeWriteRefusedError(
          `refusing write: symbolic link in workspace path at ${parts.slice(0, i + 1).join('/')}`,
        );
      }
      if (!isRealPathInsideWorkspace(current, root)) {
        throw new SafeWriteRefusedError(
          `refusing write: path resolves outside workspace at ${parts.slice(0, i + 1).join('/')}`,
        );
      }
    } catch (err) {
      if (err instanceof SafeWriteRefusedError) {
        throw err;
      }
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        const parent = path.dirname(current);
        if (parent !== root) {
          assertExistingDirectoryChain(parent, root);
        }
        break;
      }
      throw err;
    }
  }

  return path.join(root, ...parts);
}

function assertExistingDirectoryChain(absDir: string, workspaceRoot: string): void {
  const root = path.resolve(workspaceRoot);
  const resolvedDir = path.resolve(absDir);
  const rel = path.relative(root, resolvedDir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new SafeWriteRefusedError('refusing write: directory escapes workspace');
  }
  if (!rel) {
    return;
  }
  const parts = rel.split(path.sep).filter(Boolean);
  let current = root;
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]!);
    const st = lstatSync(current);
    if (st.isSymbolicLink()) {
      throw new SafeWriteRefusedError(
        `refusing write: symbolic link in workspace path at ${parts.slice(0, i + 1).join('/')}`,
      );
    }
    if (!st.isDirectory()) {
      throw new SafeWriteRefusedError(
        `refusing write: expected directory at ${parts.slice(0, i + 1).join('/')}`,
      );
    }
    if (!isRealPathInsideWorkspace(current, root)) {
      throw new SafeWriteRefusedError(
        `refusing write: path resolves outside workspace at ${parts.slice(0, i + 1).join('/')}`,
      );
    }
  }
}

/** `lstat` existence check for overwrite guards (does not follow symlinks). */
export function lstatExists(absPath: string): boolean {
  try {
    lstatSync(absPath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw err;
  }
}

export function safeWriteFile(
  workspaceRoot: string,
  relativePosixPath: string,
  contents: string,
): void {
  const absPath = assertSafeWorkspaceWritePath(workspaceRoot, relativePosixPath);
  const parent = path.dirname(absPath);
  if (!lstatExists(parent)) {
    mkdirSync(parent, { recursive: true });
    if (!isRealPathInsideWorkspace(realpathSync(parent), path.resolve(workspaceRoot))) {
      throw new SafeWriteRefusedError('refusing write: parent directory resolves outside workspace');
    }
  } else {
    assertExistingDirectoryChain(parent, workspaceRoot);
  }
  writeFileSync(absPath, contents, 'utf8');
}