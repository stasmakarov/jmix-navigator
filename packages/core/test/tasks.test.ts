import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseTaskMarkdown } from '../src/tasks/parse-task.js';
import { computeTaskStatus } from '../src/tasks/compute-status.js';
import { createFakeGitFactsProvider, createNodeGitFactsProvider } from '../src/tasks/git-facts.js';
import { getTaskByFile, scanTasks } from '../src/tasks/scan-tasks.js';
import type { BranchGitFacts } from '../src/tasks/types.js';

function writeTask(dir: string, name: string, content: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), content, 'utf8');
}

function fakeFacts(partial: Partial<BranchGitFacts>): BranchGitFacts {
  return {
    localExists: false,
    remoteExists: false,
    mergedIntoDefault: false,
    lastCommitIsoDate: null,
    prState: 'unknown',
    changedFiles: [],
    ...partial,
  };
}

describe('parseTaskMarkdown', () => {
  it('parses frontmatter, title, and ## Итог with line numbers', () => {
    const raw = `---
branch: feature/groups
parent: root-task.md
---
# Задание: Groups

## Итог
PR: https://github.com/o/r/pull/1
Коммиты: abcdef1, fedcba9
- [x] done item
- [ ] tail one
note
`;
    const doc = parseTaskMarkdown('cursor/x-task.md', raw);
    expect(doc.title).toBe('Задание: Groups');
    expect(doc.branch).toBe('feature/groups');
    expect(doc.frontmatter.parent).toBe('root-task.md');
    expect(doc.outcome.prUrls).toEqual(['https://github.com/o/r/pull/1']);
    expect(doc.outcome.commitHashes).toEqual(['abcdef1', 'fedcba9']);
    expect(doc.outcome.checked[0]?.text).toBe('done item');
    expect(doc.outcome.openTails[0]?.text).toBe('tail one');
    expect(doc.outcome.checked[0]?.line).toBe(10);
    expect(doc.outcome.openTails[0]?.line).toBe(11);
    expect(doc.outcome.bodyText).toContain('note');
    expect(doc.outcome.outcomeEmpty).toBe(false);
  });

  it('reports exact 1-based checklist line numbers with and without frontmatter (LF and CRLF)', () => {
    const withFmLf = `---\nbranch: feature/x\n---\n# Title\n\n## Итог\n- [x] checked\n- [ ] tail\n`;
    const lfDoc = parseTaskMarkdown('cursor/a.md', withFmLf);
    expect(lfDoc.outcome.checked[0]?.line).toBe(7);
    expect(lfDoc.outcome.openTails[0]?.line).toBe(8);

    const withFmCrLf =
      '---\r\nbranch: feature/x\r\n---\r\n# Title\r\n\r\n## Итог\r\n- [x] checked\r\n- [ ] tail\r\n';
    const crlfDoc = parseTaskMarkdown('cursor/a.md', withFmCrLf);
    expect(crlfDoc.outcome.checked[0]?.line).toBe(7);
    expect(crlfDoc.outcome.openTails[0]?.line).toBe(8);

    const noFm = `# Title\n\n## Итог\n- [x] checked\n- [ ] tail\n`;
    const noFmDoc = parseTaskMarkdown('cursor/b.md', noFm);
    expect(noFmDoc.outcome.checked[0]?.line).toBe(4);
    expect(noFmDoc.outcome.openTails[0]?.line).toBe(5);
  });

  it('parses PR and Коммиты on a single ## Итог line (DESIGN §9.8)', () => {
    const raw = `---
branch: feature/one
---
# Task

## Итог
PR: https://github.com/o/r/pull/99  Коммиты: abc1234, def5678
`;
    const doc = parseTaskMarkdown('cursor/one.md', raw);
    expect(doc.outcome.prUrls).toEqual(['https://github.com/o/r/pull/99']);
    expect(doc.outcome.commitHashes).toEqual(['abc1234', 'def5678']);
  });

  it('infers only feature/* branches from backticks, not file paths', () => {
    const raw = `# No header branch

See \`packages/core/src/x.ts\` first, then \`feature/nohdr\`.
`;
    const doc = parseTaskMarkdown('cursor/nohdr-task.md', raw);
    expect(doc.branch).toBe('feature/nohdr');
  });

  it('infers branch from backticks when frontmatter has no branch', () => {
    const raw = `# Legacy task

Use branch \`feature/inferred\` for work.
`;
    const doc = parseTaskMarkdown('cursor/legacy-task.md', raw);
    expect(doc.branch).toBe('feature/inferred');
    expect(doc.outcome.outcomeEmpty).toBe(true);
    expect(doc.outcome.hasOutcomeSection).toBe(false);
  });
});

describe('scanTasks', () => {
  it('chains three tasks, rolls up least-advanced status, and breaks parent cycles', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-chain-'));
    const cursorDir = path.join(tmp, 'cursor');
    writeTask(
      cursorDir,
      'root-task.md',
      `---
branch: feature/root
---
# Root
`,
    );
    writeTask(
      cursorDir,
      'fix-task.md',
      `---
branch: feature/fix
parent: root-task.md
---
# Fix
`,
    );
    writeTask(
      cursorDir,
      'fix2-task.md',
      `---
branch: feature/fix2
parent: fix-task.md
---
# Fix2
`,
    );
    writeTask(
      cursorDir,
      'cycle-a.md',
      `---
branch: feature/a
parent: cycle-b.md
---
# A
`,
    );
    writeTask(
      cursorDir,
      'cycle-b.md',
      `---
branch: feature/b
parent: cycle-a.md
---
# B
`,
    );

    const git = createFakeGitFactsProvider({
      'feature/root': fakeFacts({ remoteExists: true }),
      'feature/fix': fakeFacts({ localExists: true }),
      'feature/fix2': fakeFacts({ prState: 'open' }),
      'feature/a': fakeFacts({ localExists: true }),
      'feature/b': fakeFacts({ localExists: true }),
    });

    const result = scanTasks(tmp, { git });
    const rootChain = result.chains.find((c) => c.rootFile.endsWith('root-task.md'));
    expect(rootChain?.count).toBe(3);
    expect(rootChain?.status).toBe('in-progress');
    expect(rootChain?.files).toEqual([
      'cursor/root-task.md',
      'cursor/fix-task.md',
      'cursor/fix2-task.md',
    ]);

    const cycleChains = result.chains.filter(
      (c) => c.files.some((f) => f.endsWith('cycle-a.md') || f.endsWith('cycle-b.md')),
    );
    expect(cycleChains).toHaveLength(1);
    expect(cycleChains[0]?.count).toBe(cycleChains[0]?.files.length);
    expect(cycleChains[0]?.files).toHaveLength(2);
    expect(result.tasks.find((t) => t.file.endsWith('cycle-a.md'))?.chainRoot).toBe(
      'cursor/cycle-a.md',
    );
    expect(result.tasks.find((t) => t.file.endsWith('cycle-b.md'))?.chainRoot).toBe(
      'cursor/cycle-a.md',
    );
  });

  it('computes statuses: todo, in-progress, review, done variants, hold, dropped, unknown', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-status-'));
    const cursorDir = path.join(tmp, 'cursor');
    writeTask(cursorDir, 'todo-task.md', `---\nbranch: feature/missing\n---\n# Todo\n`);
    writeTask(cursorDir, 'wip-task.md', `---\nbranch: feature/wip\n---\n# Wip\n`);
    writeTask(cursorDir, 'review-task.md', `---\nbranch: feature/review\n---\n# Review\n`);
    writeTask(cursorDir, 'done-task.md', `---\nbranch: feature/done\n---\n# Done\n## Итог\nPR: https://x/y/pull/2\n- [x] ok\n`);
    writeTask(
      cursorDir,
      'tails-task.md',
      `---\nbranch: feature/tails\n---\n# Tails\n## Итог\n- [ ] tail\n`,
    );
    writeTask(cursorDir, 'empty-done-task.md', `---\nbranch: feature/empty\n---\n# Empty\n## Итог\n`);
    writeTask(cursorDir, 'hold-task.md', `---\nbranch: feature/h\nstatus: hold\n---\n# Hold\n`);
    writeTask(cursorDir, 'drop-task.md', `---\nbranch: feature/d\nstatus: dropped\n---\n# Drop\n`);
    writeTask(cursorDir, 'unknown-task.md', `# Unknown\n`);

    const git = createFakeGitFactsProvider({
      'feature/wip': fakeFacts({ localExists: true }),
      'feature/review': fakeFacts({ prState: 'open', localExists: true }),
      'feature/done': fakeFacts({ mergedIntoDefault: true }),
      'feature/tails': fakeFacts({ mergedIntoDefault: true }),
      'feature/empty': fakeFacts({ mergedIntoDefault: true }),
      'feature/h': fakeFacts({ localExists: true }),
      'feature/d': fakeFacts({ localExists: true }),
    });

    const byFile = (suffix: string) =>
      scanTasks(tmp, { git }).tasks.find((t) => t.file.endsWith(suffix));

    expect(byFile('todo-task.md')?.status).toBe('todo');
    expect(byFile('wip-task.md')?.status).toBe('in-progress');
    expect(byFile('review-task.md')?.status).toBe('review');
    expect(byFile('done-task.md')?.status).toBe('done');
    expect(byFile('tails-task.md')?.status).toBe('done-with-tails');
    expect(byFile('empty-done-task.md')?.status).toBe('done-no-outcome');
    expect(byFile('hold-task.md')?.status).toBe('hold');
    expect(byFile('drop-task.md')?.status).toBe('dropped');
    expect(byFile('unknown-task.md')?.status).toBe('unknown');
  });

  it('skips .cursorignore and symlink escapes', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-ignore-'));
    const cursorDir = path.join(tmp, 'cursor');
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-out-'));
    writeTask(cursorDir, 'visible-task.md', `---\nbranch: feature/v\n---\n# Visible\n`);
    writeTask(cursorDir, 'secret-task.md', `---\nbranch: feature/s\n---\n# Secret\n`);
    writeTask(outside, 'escaped-task.md', `---\nbranch: feature/e\n---\n# Escaped\n`);
    fs.writeFileSync(path.join(tmp, '.cursorignore'), 'cursor/secret-task.md\n', 'utf8');
    try {
      fs.symlinkSync(
        path.join(outside, 'escaped-task.md'),
        path.join(cursorDir, 'link-task.md'),
      );
    } catch {
      // Skip symlink assertion environments without permission.
      return;
    }

    const result = scanTasks(tmp, {
      git: createFakeGitFactsProvider({ 'feature/v': fakeFacts({ localExists: true }) }),
    });
    const files = result.tasks.map((t) => t.file);
    expect(files.some((f) => f.endsWith('visible-task.md'))).toBe(true);
    expect(files.some((f) => f.endsWith('secret-task.md'))).toBe(false);
    expect(files.some((f) => f.endsWith('link-task.md'))).toBe(false);
  });

  it('collects flat tails list', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-tails-'));
    const cursorDir = path.join(tmp, 'cursor');
    writeTask(
      cursorDir,
      't-task.md',
      `---\nbranch: feature/t\n---\n# T\n## Итог\n- [ ] one\n- [ ] two\n`,
    );
    const { tails } = scanTasks(tmp, {
      git: createFakeGitFactsProvider({ 'feature/t': fakeFacts({ localExists: true }) }),
    });
    expect(tails).toHaveLength(2);
    expect(tails.map((t) => t.text).sort()).toEqual(['one', 'two']);
  });

  it('getTaskByFile resolves file under tasks dir', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-get-'));
    const cursorDir = path.join(tmp, 'cursor');
    writeTask(cursorDir, 'one-task.md', `---\nbranch: feature/o\n---\n# One\n`);
    const git = createFakeGitFactsProvider({ 'feature/o': fakeFacts({ remoteExists: true }) });
    const task = getTaskByFile(tmp, 'one-task.md', { git });
    expect(task?.file).toBe('cursor/one-task.md');
    expect(getTaskByFile(tmp, 'missing-task.md', { git })).toBeNull();
  });
});

describe('createNodeGitFactsProvider', () => {
  it('reads branch existence, merge, last commit date, and diff in a temp git repo', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-git-'));
    const run = (args: string[]) =>
      execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });

    run(['init']);
    run(['branch', '-M', 'main']);
    run(['config', 'user.email', 't@example.com']);
    run(['config', 'user.name', 'Test']);
    fs.writeFileSync(path.join(tmp, 'a.txt'), '1\n', 'utf8');
    run(['add', 'a.txt']);
    run(['commit', '-m', 'base']);
    const base = run(['rev-parse', 'HEAD']).trim();
    run(['checkout', '-b', 'feature/work']);
    fs.writeFileSync(path.join(tmp, 'b.txt'), '2\n', 'utf8');
    run(['add', 'b.txt']);
    run(['commit', '-m', 'work']);
    run(['checkout', 'main']);
    run(['merge', 'feature/work']);

    const provider = createNodeGitFactsProvider(tmp);
    const facts = provider.getBranchFacts('feature/work', base);
    expect(facts.mergedIntoDefault).toBe(true);
    expect(facts.changedFiles).toContain('b.txt');
    expect(facts.lastCommitIsoDate).toMatch(/^\d{4}-/);
  });

  it('handles non-git directories without throwing', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-tasks-nogit-'));
    const provider = createNodeGitFactsProvider(tmp);
    expect(provider.getDefaultBranch()).toBeNull();
    expect(provider.getBranchFacts('any')).toEqual({
      localExists: false,
      remoteExists: false,
      mergedIntoDefault: false,
      lastCommitIsoDate: null,
      prState: 'unknown',
      changedFiles: [],
    });
  });
});

describe('computeTaskStatus', () => {
  it('manual dropped overrides git', () => {
    const status = computeTaskStatus(
      { status: 'dropped', branch: 'feature/x' },
      'feature/x',
      {
        prUrls: [],
        commitHashes: [],
        checked: [],
        openTails: [],
        bodyText: '',
        outcomeEmpty: true,
        hasOutcomeSection: false,
      },
      fakeFacts({ mergedIntoDefault: true }),
    );
    expect(status).toBe('dropped');
  });
});