import type {
  ScanTasksResult,
  TaskChainSummary,
  TaskRecord,
  TaskTailEntry,
} from '@jmix-navigator/core';

function formatTaskLine(task: TaskRecord): string {
  const branch = task.branch ? ` · \`${task.branch}\`` : '';
  const tails =
    task.openTailCount > 0 ? ` · хвосты: ${task.openTailCount}` : '';
  return `- **${task.status}** — ${task.title} (\`${task.file}\`)${branch}${tails}`;
}

export function formatTasksListMarkdown(data: ScanTasksResult): string {
  const tasks = data.tasks;

  const lines: string[] = ['# Задания', '', `Каталог: \`${data.tasksDir}/\``, ''];

  if (tasks.length === 0) {
    lines.push('_Нет заданий по выбранным фильтрам._', '');
    return lines.join('\n');
  }

  lines.push('## Список', '');
  for (const task of tasks) {
    lines.push(formatTaskLine(task));
  }
  lines.push('');

  if (data.chains.length > 0) {
    lines.push('## Цепочки', '');
    for (const chain of data.chains) {
      lines.push(formatChainMarkdown(chain));
      lines.push('');
    }
  }

  if (data.tails.length > 0) {
    const tails = data.tails;
    lines.push('## Хвосты', '');
    for (const tail of tails) {
      lines.push(formatTailLine(tail));
    }
    lines.push('');
  }

  return lines.join('\n');
}

function formatChainMarkdown(chain: TaskChainSummary): string {
  const files = chain.files.map((f) => `\`${f}\``).join(' → ');
  return `- **${chain.status}** — \`${chain.rootFile}\` (${chain.count}) ${files}`;
}

function formatTailLine(tail: TaskTailEntry): string {
  const branch = tail.branch ? ` \`${tail.branch}\`` : '';
  return `- \`${tail.file}:${tail.line}\`${branch} — ${tail.text}`;
}

export function formatTaskShowMarkdown(
  task: TaskRecord,
  chain: TaskChainSummary | undefined,
): string {
  const lines: string[] = [
    `# ${task.title}`,
    '',
    `| | |`,
    `|---|---|`,
    `| Файл | \`${task.file}\` |`,
    `| Статус | **${task.status}** |`,
    `| Ветка | ${task.branch ? `\`${task.branch}\`` : '—'} |`,
    `| Base | ${task.base ? `\`${task.base}\`` : '—'} |`,
    `| Parent | ${task.parent ? `\`${task.parent}\`` : '—'} |`,
    '',
  ];

  if (chain) {
    lines.push(
      `Цепочка: **${chain.status}** · ${chain.count} файл(ов) · ${chain.files.map((f) => `\`${f}\``).join(' → ')}`,
      '',
    );
  }

  lines.push('## Итог', '');
  if (!task.outcome.hasOutcomeSection) {
    lines.push('_Секция ## Итог отсутствует._', '');
  } else {
    if (task.outcome.prUrls.length > 0) {
      lines.push(`PR: ${task.outcome.prUrls.join(' ')}`);
    }
    if (task.outcome.commitHashes.length > 0) {
      lines.push(`Коммиты: ${task.outcome.commitHashes.join(', ')}`);
    }
    for (const item of task.outcome.checked) {
      lines.push(`- [x] ${item.text}`);
    }
    for (const item of task.outcome.openTails) {
      lines.push(`- [ ] ${item.text}`);
    }
    if (task.outcome.bodyText) {
      lines.push('', task.outcome.bodyText);
    }
    if (task.outcome.outcomeEmpty) {
      lines.push('', '_Итог пуст._');
    }
    lines.push('');
  }

  if (task.outcome.openTails.length > 0) {
    lines.push('## Открытые хвосты', '');
    for (const tail of task.outcome.openTails) {
      lines.push(`- строка ${tail.line}: ${tail.text}`);
    }
    lines.push('');
  }

  if (task.git && task.git.changedFiles.length > 0) {
    lines.push('## Изменённые файлы (base..branch)', '');
    for (const file of task.git.changedFiles) {
      lines.push(`- \`${file}\``);
    }
    lines.push('');
  }

  return lines.join('\n');
}