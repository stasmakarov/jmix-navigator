import { execFileSync } from 'node:child_process';
import path from 'node:path';

import type { BranchGitFacts, GitFactsProvider } from './types.js';

const EMPTY_FACTS: BranchGitFacts = {
  localExists: false,
  remoteExists: false,
  mergedIntoDefault: false,
  lastCommitIsoDate: null,
  prState: 'unknown',
  changedFiles: [],
};

function gitTry(workspaceRoot: string, args: string[]): string | null {
  try {
    const out = execFileSync('git', args, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trimEnd();
  } catch {
    return null;
  }
}

function isGitRepository(workspaceRoot: string): boolean {
  const out = gitTry(workspaceRoot, ['rev-parse', '--is-inside-work-tree']);
  return out === 'true';
}

function refExists(workspaceRoot: string, ref: string): boolean {
  return gitTry(workspaceRoot, ['rev-parse', '--verify', ref]) !== null;
}

function resolveDefaultBranch(workspaceRoot: string): string | null {
  const originHead = gitTry(workspaceRoot, [
    'symbolic-ref',
    '--short',
    'refs/remotes/origin/HEAD',
  ]);
  if (originHead?.startsWith('origin/')) {
    return originHead.slice('origin/'.length);
  }
  if (refExists(workspaceRoot, 'refs/heads/main')) {
    return 'main';
  }
  if (refExists(workspaceRoot, 'refs/heads/master')) {
    return 'master';
  }
  const current = gitTry(workspaceRoot, ['branch', '--show-current']);
  return current || null;
}

function isAncestor(workspaceRoot: string, ancestor: string, descendant: string): boolean {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
      cwd: workspaceRoot,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function lastCommitIso(workspaceRoot: string, ref: string): string | null {
  return gitTry(workspaceRoot, ['log', '-1', '--format=%cI', ref]);
}

function diffNameOnly(workspaceRoot: string, base: string, branch: string): string[] {
  const out = gitTry(workspaceRoot, ['diff', '--name-only', `${base}..${branch}`]);
  if (!out) {
    return [];
  }
  return out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/\\/g, '/'));
}

function resolveRef(workspaceRoot: string, name: string): string | null {
  if (refExists(workspaceRoot, name)) {
    return name;
  }
  if (refExists(workspaceRoot, `refs/heads/${name}`)) {
    return name;
  }
  return null;
}

export function createNodeGitFactsProvider(workspaceRoot: string): GitFactsProvider {
  const root = path.resolve(workspaceRoot);
  const enabled = isGitRepository(root);
  let defaultBranchCache: string | null | undefined;

  function getDefaultBranch(): string | null {
    if (!enabled) {
      return null;
    }
    if (defaultBranchCache === undefined) {
      defaultBranchCache = resolveDefaultBranch(root);
    }
    return defaultBranchCache;
  }

  function getBranchFacts(branch: string, base?: string): BranchGitFacts {
    if (!enabled) {
      return { ...EMPTY_FACTS };
    }

    const localExists = refExists(root, `refs/heads/${branch}`);
    const remoteExists = refExists(root, `refs/remotes/origin/${branch}`);

    const branchRef = localExists
      ? branch
      : remoteExists
        ? `origin/${branch}`
        : null;

    const defaultBranch = getDefaultBranch();
    let mergedIntoDefault = false;
    if (branchRef && defaultBranch) {
      const defaultRef = refExists(root, `refs/heads/${defaultBranch}`)
        ? defaultBranch
        : refExists(root, `refs/remotes/origin/${defaultBranch}`)
          ? `origin/${defaultBranch}`
          : defaultBranch;
      mergedIntoDefault = isAncestor(root, branchRef, defaultRef);
    }

    const lastCommitIsoDate = branchRef ? lastCommitIso(root, branchRef) : null;

    let changedFiles: string[] = [];
    if (branchRef && base) {
      const baseRef = resolveRef(root, base);
      if (baseRef && refExists(root, branchRef)) {
        changedFiles = diffNameOnly(root, baseRef, branchRef);
      }
    }

    return {
      localExists,
      remoteExists,
      mergedIntoDefault,
      lastCommitIsoDate,
      prState: 'unknown',
      changedFiles,
    };
  }

  return {
    getDefaultBranch,
    getBranchFacts,
  };
}

/** In-memory git facts for unit tests. */
export function createFakeGitFactsProvider(
  map: Record<string, BranchGitFacts>,
  defaultBranch: string | null = 'main',
): GitFactsProvider {
  return {
    getDefaultBranch: () => defaultBranch,
    getBranchFacts: (branch: string, base?: string) => {
      const key = base ? `${branch}@${base}` : branch;
      return map[key] ?? map[branch] ?? { ...EMPTY_FACTS };
    },
  };
}