import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  createFakeGitFactsProvider,
  scanTasks,
  type BranchGitFacts,
  type TaskRecord,
} from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import {
  buildTasksTreeModel,
  chainRowDescription,
  getTasksTreeChildren,
} from '../src/tasks/build-tasks-tree-model.js';
import {
  annotateTailLineWithFollowUp,
  findFrontmatterStatusLine,
  planStatusOverrideEdit,
} from '../src/tasks/frontmatter-edit.js';
import { resolveContainedTaskFilePath } from '../src/tasks/tasks-dir-path.js';
import { buildJmixTasksRuleFile, decideRuleOverwrite } from '../src/tasks/jmix-tasks-rule.js';
import {
  formatCopyForAgent,
  newTaskMarkdown,
  slugFromTitle,
} from '../src/tasks/task-templates.js';
import {
  computePanelBadgeCount,
  statusToGroupId,
  taskStatusPresentation,
} from '../src/tasks/task-presentation.js';
import type { TasksChainTreeNode, TasksTailTreeNode } from '../src/tasks/tasks-tree-types.js';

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

function writeTask(dir: string, name: string, content: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), content, 'utf8');
}

describe('tasks tree grouping and chains', () => {
  it('places tasks in status groups and rolls up multi-file chains', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-tasks-tree-'));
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
      'solo-todo-task.md',
      `---
branch: feature/solo
---
# Solo todo
`,
    );

    const git = createFakeGitFactsProvider({
      'feature/root': fakeFacts({ localExists: true, prState: 'open' }),
      'feature/fix': fakeFacts({ localExists: true }),
      'feature/fix2': fakeFacts({ localExists: true }),
      'feature/solo': fakeFacts({}),
    });
    const data = scanTasks(tmp, { git });
    const model = buildTasksTreeModel(data);

    const inProgressGroup = model.roots.find((g) => g.groupId === 'in-progress');
    expect(inProgressGroup).toBeDefined();
    const inProgressChildren = getTasksTreeChildren(inProgressGroup!) ?? [];
    const chain = inProgressChildren.find((n) => n.kind === 'chain');
    expect(chain).toBeDefined();
    expect(chainRowDescription(chain as TasksChainTreeNode)).toBe('3 tasks');

    const pendingGroup = model.roots.find((g) => g.groupId === 'pending');
    const pendingTasks = (getTasksTreeChildren(pendingGroup!) ?? []).filter((n) => n.kind === 'task');
    expect(pendingTasks.some((t) => t.kind === 'task' && t.file.endsWith('solo-todo-task.md'))).toBe(
      true,
    );
    expect(pendingTasks.some((t) => t.file.includes('root-task'))).toBe(false);
  });

  it('exposes tail children with exact 1-based line for open command', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-tasks-tails-'));
    const cursorDir = path.join(tmp, 'cursor');
    writeTask(
      cursorDir,
      'tails-task.md',
      `---
branch: feature/done
---
# Done tails

## Итог
- [ ] tail alpha
`,
    );
    const git = createFakeGitFactsProvider({
      'feature/done': fakeFacts({ mergedIntoDefault: true }),
    });
    const data = scanTasks(tmp, { git });
    const model = buildTasksTreeModel(data);
    const tailsGroup = model.roots.find((g) => g.groupId === 'tails');
    const flat = getTasksTreeChildren(tailsGroup!) ?? [];
    expect(flat).toHaveLength(1);
    const tail = flat[0] as TasksTailTreeNode;
    expect(tail.line).toBe(data.tails[0]!.line);

    const doneGroup = model.roots.find((g) => g.groupId === 'done-with-tails');
    const taskNode = (getTasksTreeChildren(doneGroup!) ?? []).find((n) => n.kind === 'task');
    const tailChildren = getTasksTreeChildren(taskNode!) ?? [];
    expect((tailChildren[0] as TasksTailTreeNode).line).toBe(tail.line);
  });
});

describe('task presentation', () => {
  it('maps statuses to icons, colors, and descriptions', () => {
    const task = {
      status: 'in-progress',
      branch: 'feature/x',
      git: { lastCommitIsoDate: new Date(Date.now() - 3_600_000).toISOString() },
      openTailCount: 0,
      outcome: { prUrls: [], openTails: [] },
    } as TaskRecord;
    const pres = taskStatusPresentation('in-progress', task);
    expect(pres.iconId).toBe('sync');
    expect(pres.themeColorId).toBe('charts.blue');
    expect(pres.description).toContain('feature/x');

    const tailsPres = taskStatusPresentation('done-with-tails', {
      ...task,
      status: 'done-with-tails',
      openTailCount: 2,
    } as TaskRecord);
    expect(tailsPres.description).toBe('tails: 2');

    expect(statusToGroupId('hold')).toBe('pending');
    expect(statusToGroupId('done-no-outcome')).toBe('done-with-tails');
  });

  it('computes panel badge from in-progress and review only', () => {
    const tasks = [
      { status: 'in-progress' },
      { status: 'review' },
      { status: 'todo' },
    ] as TaskRecord[];
    expect(computePanelBadgeCount(tasks)).toBe(2);
    expect(computePanelBadgeCount([{ status: 'todo' } as TaskRecord])).toBeUndefined();
  });
});

describe('task templates and frontmatter edits', () => {
  it('builds new task markdown template', () => {
    const md = newTaskMarkdown('My feature', 'feature/my');
    expect(md).toContain('branch: feature/my');
    expect(md).toContain('# Задание: My feature');
    expect(md).toContain('## Готово, когда');
    expect(md).toContain('## Итог');
    expect(slugFromTitle('Fix Groups!')).toBe('fix-groups');
  });

  it('plans status override on UTF-8 BOM files', () => {
    const bomRaw = `\uFEFF---\nbranch: feature/x\n---\n# Title\n`;
    const holdPlan = planStatusOverrideEdit(bomRaw, 'hold');
    expect(holdPlan).toEqual({ mode: 'insert', beforeLine: 2, text: 'status: hold' });

    const withStatus = `\uFEFF---\nbranch: feature/x\nstatus: hold\n---\n`;
    expect(planStatusOverrideEdit(withStatus, 'dropped')).toEqual({
      mode: 'replace',
      line: 2,
      text: 'status: dropped',
    });
  });

  it('plans status override replace/insert/clear', () => {
    const raw = `---
branch: feature/x
---
# T
`;
    expect(findFrontmatterStatusLine(raw)).toBeNull();
    const holdPlan = planStatusOverrideEdit(raw, 'hold');
    expect(holdPlan).toEqual({ mode: 'insert', beforeLine: 2, text: 'status: hold' });

    const withStatus = `---
branch: feature/x
status: hold
---
`;
    const clearPlan = planStatusOverrideEdit(withStatus, 'clear');
    expect(clearPlan).toEqual({ mode: 'delete', line: 2 });
  });

  it('annotates parent tail with follow-up link', () => {
    expect(annotateTailLineWithFollowUp('- [ ] do thing', 'cursor/fix-task.md')).toBe(
      '- [ ] do thing → cursor/fix-task.md',
    );
  });

  it('adds copy-for-agent instruction', () => {
    const out = formatCopyForAgent('# Task\nbody');
    expect(out).toContain('## Итог');
    expect(out).toContain('В конце работы');
  });
});

describe('tasksDir path containment', () => {
  it('accepts a normal relative tasks dir and rejects escapes', () => {
    const ws = path.resolve('/workspace/project');
    expect(resolveContainedTaskFilePath(ws, 'cursor', 'my-task.md')).toEqual({
      ok: true,
      tasksDirRel: 'cursor',
      relPath: 'cursor/my-task.md',
    });
    const escaped = resolveContainedTaskFilePath(ws, '../outside', 'my-task.md');
    expect(escaped.ok).toBe(false);
    if (!escaped.ok) {
      expect(escaped.error).toContain('jmixNavigator.tasks.dir');
    }
  });
});

describe('jmix-tasks.mdc generator safeguard', () => {
  it('refuses overwrite when generator marker is missing', () => {
    const decision = decideRuleOverwrite('# user rules\n');
    expect(decision).toEqual({ action: 'abort', reason: 'user_modified' });
  });

  it('allows write for new file and matching generator hash', () => {
    expect(decideRuleOverwrite(undefined)).toEqual({ action: 'write' });
    const file = buildJmixTasksRuleFile('cursor');
    expect(decideRuleOverwrite(file)).toEqual({ action: 'write' });
    expect(file).toContain('alwaysApply: false');
    expect(file).toContain('cursor/');
  });

  it('refuses when body was edited but generator comment left stale', () => {
    const file = buildJmixTasksRuleFile('cursor').replace('не меняй', 'NEVER EDIT');
    expect(decideRuleOverwrite(file)).toEqual({
      action: 'abort',
      reason: 'user_modified',
    });
  });

  it('refuses when frontmatter was edited but generator comment left stale', () => {
    const file = buildJmixTasksRuleFile('cursor').replace(
      'alwaysApply: false',
      'alwaysApply: true',
    );
    expect(decideRuleOverwrite(file)).toEqual({
      action: 'abort',
      reason: 'user_modified',
    });
  });
});