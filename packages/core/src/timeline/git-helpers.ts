import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type GitExecFailure = 'git-unavailable' | 'git-failed';

export type GitExecResult =
  | { ok: true; stdout: string }
  | { ok: false; reason: GitExecFailure };

export async function gitExec(
  workspaceRoot: string,
  args: string[],
  timeoutMs: number,
): Promise<GitExecResult> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 32 * 1024 * 1024,
    });
    return { ok: true, stdout: typeof stdout === 'string' ? stdout : String(stdout) };
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      return { ok: false, reason: 'git-unavailable' };
    }
    return { ok: false, reason: 'git-failed' };
  }
}

/** Reject refs that could be interpreted as CLI flags or shell/git metacharacters. */
function refHasWhitespaceOrControlChars(ref: string): boolean {
  for (let i = 0; i < ref.length; i++) {
    const code = ref.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
    if (ref[i] === ' ' || ref[i] === '\t') {
      return true;
    }
  }
  return /\s/.test(ref);
}

export function assertValidGitRef(ref: string): void {
  if (refHasWhitespaceOrControlChars(ref)) {
    throw new Error(`invalid git ref (whitespace or control characters): ${ref}`);
  }
  const trimmed = ref.trim();
  if (!trimmed) {
    throw new Error('git ref must be non-empty');
  }
  if (trimmed.startsWith('-')) {
    throw new Error(`invalid git ref (leading '-'): ${trimmed}`);
  }
}

export async function resolveGitCommit(
  workspaceRoot: string,
  ref: string,
  timeoutMs = 30_000,
): Promise<string | undefined> {
  assertValidGitRef(ref);
  const result = await gitExec(workspaceRoot, ['rev-parse', '--verify', `${ref}^{commit}`], timeoutMs);
  return result.ok ? result.stdout.trim() : undefined;
}

export async function isInsideGitWorkTree(
  workspaceRoot: string,
  timeoutMs = 30_000,
): Promise<boolean> {
  const result = await gitExec(workspaceRoot, ['rev-parse', '--is-inside-work-tree'], timeoutMs);
  return result.ok && result.stdout.trim() === 'true';
}

export async function extractGitArchiveToDirectory(
  workspaceRoot: string,
  ref: string,
  targetDir: string,
  timeoutMs = 120_000,
): Promise<void> {
  assertValidGitRef(ref);
  const root = path.resolve(workspaceRoot);
  await mkdir(targetDir, { recursive: true });
  const archivePath = path.join(targetDir, '.jmix-navigator-archive.tar');
  const archive = await gitExec(
    root,
    ['archive', '--format=tar', '--output', archivePath, ref],
    timeoutMs,
  );
  if (!archive.ok) {
    throw new Error(archive.reason === 'git-unavailable' ? 'git command not available' : 'git archive failed');
  }
  await execFileAsync('tar', ['-xf', archivePath, '-C', targetDir], {
    cwd: root,
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
  });
  await rm(archivePath, { force: true });
}

export async function withGitArchiveDirectory<T>(
  workspaceRoot: string,
  ref: string,
  fn: (extractedRoot: string) => Promise<T>,
): Promise<T> {
  const root = path.resolve(workspaceRoot);
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'jmix-nav-diff-'));
  try {
    await extractGitArchiveToDirectory(root, ref, tempDir);
    return await fn(tempDir);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

export interface GitChangesetDateInfo {
  commitHash?: string;
  commitDate?: string;
  commitAuthor?: string;
  dateSource: 'git-first-commit' | 'git-last-commit' | 'none';
}

export async function lookupChangesetGitDates(
  workspaceRoot: string,
  changelogFile: string,
  changesetId: string,
  author: string,
  mode: 'first' | 'last',
  timeoutMs = 30_000,
): Promise<GitChangesetDateInfo> {
  const inside = await isInsideGitWorkTree(workspaceRoot, timeoutMs);
  if (!inside) {
    return { dateSource: 'none' };
  }
  const needle = `changeSet id="${changesetId}"`;
  const authorNeedle = `author="${author}"`;
  const args =
    mode === 'first'
      ? ['log', '--reverse', '--format=%H%x00%aI%x00%an', '-G', needle, '--', changelogFile]
      : ['log', '--format=%H%x00%aI%x00%an', '-G', needle, '--', changelogFile];

  const result = await gitExec(workspaceRoot, args, timeoutMs);
  if (!result.ok) {
    return { dateSource: 'none' };
  }
  for (const line of result.stdout.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    const [hash, date, ...authorParts] = line.split('\0');
    if (!hash || !date) {
      continue;
    }
    if (!result.stdout.includes(authorNeedle)) {
      // still accept when pickaxe matched id only
    }
    return {
      commitHash: hash,
      commitDate: date,
      commitAuthor: authorParts.join('\0') || undefined,
      dateSource: mode === 'first' ? 'git-first-commit' : 'git-last-commit',
    };
  }
  return { dateSource: 'none' };
}