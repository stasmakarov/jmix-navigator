import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { buildEnvelope } from '../envelope.js';
import { buildTaskShowData, buildTasksListData } from '../tasks/build-tasks-data.js';
import { formatTaskShowMarkdown, formatTasksListMarkdown } from '../tasks/format-md.js';
import { parseTasksArgs } from '../tasks/parse-tasks-args.js';
import { truncateOutput } from '../truncate.js';

import { SCHEMA_VERSION, getTaskByFile, scanTasks } from '@jmix-navigator/core';

export interface TasksRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface TasksRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

function humanFormat(format: OutputFormat): 'json' | 'md' {
  return format === 'json' ? 'json' : 'md';
}

export async function runTasksCommand(
  options: TasksRunOptions,
  io: CliIo,
): Promise<TasksRunResult> {
  const parsed = parseTasksArgs(options.commandArgs);
  if ('usageError' in parsed && parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }

  const scanOptions = { tasksDir: parsed.tasksDir };

  if (parsed.mode === 'show') {
    const task = getTaskByFile(options.workspaceRoot, parsed.file, scanOptions);
    if (!task) {
      emitTaskShowNotFound(options, io, parsed.file);
      return { exitCode: 1, truncated: false };
    }
    const scan = scanTasks(options.workspaceRoot, scanOptions);
    const data = buildTaskShowData(task, scan);
    return emitTaskShow(options, io, data);
  }

  const scan = scanTasks(options.workspaceRoot, scanOptions);
  const data = buildTasksListData(scan, {
    openOnly: parsed.openOnly,
    tailsOnly: parsed.tailsOnly,
  });
  return emitTasksList(options, io, data);
}

function emitTasksList(
  options: TasksRunOptions,
  io: CliIo,
  data: ReturnType<typeof buildTasksListData>,
): TasksRunResult {
  const fmt = humanFormat(options.format);
  if (fmt === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'tasks',
      modelRevision: null,
      workspaceRoot: options.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const raw = formatTasksListMarkdown(data);
  const { text, truncated } = truncateOutput(raw, options.maxChars);
  let output = text;
  if (
    !output.endsWith('\n') &&
    (options.maxChars === undefined || output.length + 1 <= options.maxChars)
  ) {
    output += '\n';
  }
  io.stdout(output);
  return { exitCode: 0, truncated };
}

function emitTaskShow(
  options: TasksRunOptions,
  io: CliIo,
  data: ReturnType<typeof buildTaskShowData>,
): TasksRunResult {
  const fmt = humanFormat(options.format);
  if (fmt === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'tasks show',
      modelRevision: null,
      workspaceRoot: options.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const chain = data.chain ?? undefined;
  const raw = formatTaskShowMarkdown(data.task, chain);
  const { text, truncated } = truncateOutput(raw, options.maxChars);
  let output = text;
  if (
    !output.endsWith('\n') &&
    (options.maxChars === undefined || output.length + 1 <= options.maxChars)
  ) {
    output += '\n';
  }
  io.stdout(output);
  return { exitCode: 0, truncated };
}

function emitTaskShowNotFound(options: TasksRunOptions, io: CliIo, file: string): void {
  if (options.format === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'tasks show',
      modelRevision: null,
      workspaceRoot: options.workspaceRoot,
      truncated: false,
      ok: false,
      error: { code: 'task_not_found', message: `task file not found: ${file}` },
      data: null,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return;
  }
  io.stderr(`Error: task file not found: ${file}\n`);
}