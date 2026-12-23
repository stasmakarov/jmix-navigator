import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { toRepoRelativePath } from '../discovery/paths.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';

const execFileAsync = promisify(execFile);

export interface GitOverlayChangedFile {
  path: string;
  indexStatus: string;
  workTreeStatus: string;
}

export interface GitOverlayHotspot {
  path: string;
  commitCount: number;
}

export interface GitOverlayRecentCommit {
  hash: string;
  date: string;
  subject: string;
  files: string[];
}

export interface GitOverlayResult {
  available: boolean;
  reason?: string;
  sinceDays: number;
  changedFiles: GitOverlayChangedFile[];
  hotspots: GitOverlayHotspot[];
  recentCommits: GitOverlayRecentCommit[];
}

export interface CollectGitOverlayOptions {
  sinceDays?: number;
  respectCursorIgnore?: boolean;
  timeoutMs?: number;
}

const COMMIT_MARKER = '__COMMIT__';

function emptyOverlay(sinceDays: number, reason: string): GitOverlayResult {
  return {
    available: false,
    reason,
    sinceDays,
    changedFiles: [],
    hotspots: [],
    recentCommits: [],
  };
}

type GitExecResult =
  | { ok: true; stdout: string }
  | { ok: false; reason: 'git-unavailable' | 'git-failed' };

async function gitExec(
  workspaceRoot: string,
  args: string[],
  timeoutMs: number,
): Promise<GitExecResult> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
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

async function gitOutput(
  workspaceRoot: string,
  args: string[],
  timeoutMs: number,
): Promise<string | null> {
  const result = await gitExec(workspaceRoot, args, timeoutMs);
  return result.ok ? result.stdout : null;
}

function normalizeGitPath(workspaceRoot: string, rawPath: string): string | null {
  let p = rawPath.trim();
  if (!p) {
    return null;
  }
  if (p.startsWith('"') && p.endsWith('"')) {
    p = p
      .slice(1, -1)
      .replace(/\\(["\\nrt])/g, (_, c: string) => {
        if (c === 'n') {
          return '\n';
        }
        if (c === 't') {
          return '\t';
        }
        if (c === 'r') {
          return '\r';
        }
        return c;
      });
  }
  p = p.replace(/\\/g, '/');
  if (path.isAbsolute(p)) {
    p = toRepoRelativePath(p, workspaceRoot);
  }
  p = normalizeWorkspaceRelativePath(p);
  if (p.startsWith('..') || path.isAbsolute(p)) {
    return null;
  }
  return p;
}

function parseStatusPorcelain(
  workspaceRoot: string,
  text: string,
): GitOverlayChangedFile[] {
  const out: GitOverlayChangedFile[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.length < 3) {
      continue;
    }
    const indexStatus = line[0] ?? ' ';
    const workTreeStatus = line[1] ?? ' ';
    let pathPart = line.slice(2).trimStart();
    if (pathPart.includes(' -> ')) {
      const parts = pathPart.split(' -> ');
      pathPart = parts[parts.length - 1] ?? pathPart;
    }
    const normalized = normalizeGitPath(workspaceRoot, pathPart);
    if (!normalized) {
      continue;
    }
    out.push({ path: normalized, indexStatus, workTreeStatus });
  }
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

function parseLogNameOnly(
  workspaceRoot: string,
  text: string,
): { commits: GitOverlayRecentCommit[]; fileCounts: Map<string, number> } {
  const commits: GitOverlayRecentCommit[] = [];
  const fileCounts = new Map<string, number>();
  let current: GitOverlayRecentCommit | undefined;

  const flush = () => {
    if (!current) {
      return;
    }
    current.files.sort((a, b) => a.localeCompare(b));
    commits.push(current);
    for (const f of current.files) {
      fileCounts.set(f, (fileCounts.get(f) ?? 0) + 1);
    }
    current = undefined;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line) {
      continue;
    }
    if (line.startsWith(COMMIT_MARKER)) {
      flush();
      const payload = line.slice(COMMIT_MARKER.length);
      const [hash, date, ...subjectParts] = payload.split('|');
      if (!hash || !date) {
        continue;
      }
      current = {
        hash,
        date,
        subject: subjectParts.join('|'),
        files: [],
      };
      continue;
    }
    if (!current) {
      continue;
    }
    const normalized = normalizeGitPath(workspaceRoot, line);
    if (normalized) {
      current.files.push(normalized);
    }
  }
  flush();

  return { commits, fileCounts };
}

function filterIgnored<T extends { path: string }>(
  items: T[],
  respectCursorIgnore: boolean,
  workspaceRoot: string,
): T[] {
  if (!respectCursorIgnore) {
    return items;
  }
  const rules = loadCursorIgnoreRules(workspaceRoot);
  if (!rules) {
    return items;
  }
  return items.filter((item) => !isPathIgnored(item.path, rules));
}

export async function collectGitOverlay(
  workspaceRoot: string,
  options: CollectGitOverlayOptions = {},
): Promise<GitOverlayResult> {
  const sinceDays = options.sinceDays ?? 30;
  const respectCursorIgnore = options.respectCursorIgnore ?? true;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const root = path.resolve(workspaceRoot);

  const gitProbe = await gitExec(root, ['--version'], timeoutMs);
  if (!gitProbe.ok && gitProbe.reason === 'git-unavailable') {
    return emptyOverlay(sinceDays, 'git command not available');
  }

  const inside = await gitExec(root, ['rev-parse', '--is-inside-work-tree'], timeoutMs);
  if (!inside.ok) {
    return emptyOverlay(
      sinceDays,
      inside.reason === 'git-unavailable' ? 'git command not available' : 'not a git repository',
    );
  }
  if (inside.stdout.trim() !== 'true') {
    return emptyOverlay(sinceDays, 'not a git repository');
  }

  const statusText = await gitOutput(root, ['status', '--porcelain'], timeoutMs);
  if (statusText === null) {
    return emptyOverlay(sinceDays, 'git status failed');
  }

  const sinceDate = new Date();
  sinceDate.setUTCDate(sinceDate.getUTCDate() - sinceDays);
  const sinceIso = sinceDate.toISOString().slice(0, 10);

  const logText =
    (await gitOutput(
      root,
      [
        'log',
        `--since=${sinceIso}`,
        '--name-only',
        `--pretty=format:${COMMIT_MARKER}%H|%aI|%s`,
      ],
      timeoutMs,
    )) ?? '';

  let changedFiles = parseStatusPorcelain(root, statusText);
  changedFiles = filterIgnored(changedFiles, respectCursorIgnore, root);

  const { commits, fileCounts } = parseLogNameOnly(root, logText);
  let recentCommits = commits;
  if (respectCursorIgnore) {
    const rules = loadCursorIgnoreRules(root);
    if (rules) {
      recentCommits = commits
        .map((c) => ({
          ...c,
          files: c.files.filter((f) => !isPathIgnored(f, rules)),
        }))
        .filter((c) => c.files.length > 0 || c.subject.length > 0);
    }
  }

  const hotspots: GitOverlayHotspot[] = [];
  for (const [filePath, commitCount] of fileCounts) {
    if (respectCursorIgnore) {
      const rules = loadCursorIgnoreRules(root);
      if (rules && isPathIgnored(filePath, rules)) {
        continue;
      }
    }
    hotspots.push({ path: filePath, commitCount });
  }
  hotspots.sort(
    (a, b) => b.commitCount - a.commitCount || a.path.localeCompare(b.path),
  );

  return {
    available: true,
    sinceDays,
    changedFiles,
    hotspots,
    recentCommits,
  };
}