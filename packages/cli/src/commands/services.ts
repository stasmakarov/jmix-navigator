import {
  buildServicesIndex,
  computeModelRevision,
  getServiceContext,
  scanProject,
  SCHEMA_VERSION,
  type ServiceContextResult,
  type ServicesIndex,
} from '@jmix-navigator/core';

function springBeanName(className: string): string {
  if (!className) {
    return className;
  }
  return className.charAt(0).toLowerCase() + className.slice(1);
}

import { parseServicesArgs } from '../arch/parse-services-args.js';
import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { truncateOutput } from '../truncate.js';

export interface ServicesRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface ServicesRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export interface ServiceListRow {
  beanId: string;
  beanName: string;
  fqn: string;
  moduleId: string;
  dependencyCount: number;
  consumerCount: number;
}

export interface ServicesListData {
  services: ServiceListRow[];
  total: number;
}

function serializeIndexList(index: ServicesIndex): ServicesListData {
  const services = index.beans
    .map((entry) => ({
      beanId: entry.bean.id,
      beanName: entry.bean.beanName ?? springBeanName(entry.bean.name),
      fqn: entry.bean.fqn,
      moduleId: entry.bean.moduleId,
      dependencyCount: entry.dependencies.length,
      consumerCount: entry.knownConsumers.length,
    }))
    .sort((a, b) => a.fqn.localeCompare(b.fqn));
  return { services, total: services.length };
}

function formatServiceContextMarkdown(ctx: ServiceContextResult): string {
  const lines = [
    `# Service: ${ctx.bean.fqn}`,
    '',
    `- Bean id: \`${ctx.bean.id}\``,
    `- Bean name: \`${ctx.bean.beanName ?? springBeanName(ctx.bean.name)}\``,
    `- Module: \`${ctx.bean.moduleId}\``,
    '',
    '## Dependencies',
  ];
  if (ctx.dependencies.length === 0) {
    lines.push('_None._');
  } else {
    for (const dep of ctx.dependencies) {
      const loc = `${dep.provenance.file}:${dep.provenance.line}`;
      lines.push(
        `- **${dep.kind}** \`${dep.declaredType}\` → ${dep.resolution} ${dep.targetBeanId ? `(→ ${dep.targetBeanId})` : ''} — \`${loc}\`${dep.reason ? ` — ${dep.reason}` : ''}`,
      );
    }
  }
  lines.push('', '## Known consumers');
  if (ctx.knownConsumers.length === 0) {
    lines.push('_None._');
  } else {
    for (const c of ctx.knownConsumers) {
      lines.push(
        `- **${c.kind}** ${c.label} (\`${c.id}\`) — \`${c.provenance.file}:${c.provenance.line}\``,
      );
    }
  }
  if (ctx.partialReasons.length > 0) {
    lines.push('', '## Partial resolution reasons');
    for (const r of ctx.partialReasons) {
      lines.push(`- ${r}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

function formatServicesListMarkdown(data: ServicesListData): string {
  const lines = ['# Services index', '', `Total beans: **${data.total}**`, ''];
  for (const row of data.services) {
    lines.push(
      `- \`${row.fqn}\` (deps ${row.dependencyCount}, consumers ${row.consumerCount})`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

export async function runServicesCommand(
  options: ServicesRunOptions,
  io: CliIo,
): Promise<ServicesRunResult> {
  const parsed = parseServicesArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }

  const outFormat =
    options.format === 'json' ? 'json' : options.format === 'md' ? 'md' : 'text';

  let scan;
  let modelRevision: string;
  try {
    scan = await scanProject(options.workspaceRoot);
    modelRevision = computeModelRevision(scan);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (outFormat === 'json') {
      const envelope = buildEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        command: 'services',
        modelRevision: null,
        workspaceRoot: options.workspaceRoot,
        truncated: false,
        ok: false,
        error: { code: 'scan_failed', message },
        data: null,
      });
      io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    } else {
      io.stderr(`Error: scan failed: ${message}\n`);
    }
    return { exitCode: 3, truncated: false };
  }

  const index = buildServicesIndex(options.workspaceRoot, scan, { respectCursorIgnore: true });

  if (!parsed.beanName) {
    const data = serializeIndexList(index);
    if (outFormat === 'json') {
      const envelope = buildEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        command: 'services',
        modelRevision,
        workspaceRoot: scan.workspaceRoot,
        truncated: false,
        ok: true,
        error: null,
        data,
      });
      io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
      return { exitCode: 0, truncated: false };
    }
    const rawText =
      outFormat === 'md' ? formatServicesListMarkdown(data) : formatServicesListText(data);
    const { text, truncated } = truncateOutput(rawText, options.maxChars);
    io.stdout(text.endsWith('\n') ? text : `${text}\n`);
    return { exitCode: 0, truncated };
  }

  const ctx = getServiceContext(index, parsed.beanName);
  if (!ctx) {
    const candidates = findServiceCandidates(index, parsed.beanName);
    if (outFormat === 'json') {
      const envelope = buildEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        command: 'services',
        modelRevision,
        workspaceRoot: scan.workspaceRoot,
        truncated: false,
        ok: false,
        error: { code: 'not_found', message: `No service matched "${parsed.beanName}"` },
        data: { bean: parsed.beanName, candidates },
      });
      io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
      return { exitCode: 1, truncated: false };
    }
    io.stderr(`Error: no service matched "${parsed.beanName}"\n`);
    if (candidates.length > 0) {
      io.stderr(`Candidates: ${candidates.join(', ')}\n`);
    }
    return { exitCode: 1, truncated: false };
  }

  const data = {
    bean: ctx.bean.fqn,
    beanId: ctx.bean.id,
    beanName: ctx.bean.beanName ?? springBeanName(ctx.bean.name),
    dependencies: ctx.dependencies,
    knownConsumers: ctx.knownConsumers,
    partialReasons: ctx.partialReasons,
  };

  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'services',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const rawText =
    outFormat === 'md' ? formatServiceContextMarkdown(ctx) : formatServiceContextText(ctx);
  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  io.stdout(text.endsWith('\n') ? text : `${text}\n`);
  return { exitCode: 0, truncated };
}

function findServiceCandidates(index: ServicesIndex, query: string): string[] {
  const q = query.trim().toLowerCase();
  const names = new Set<string>();
  for (const entry of index.beans) {
    const simple = entry.bean.name.toLowerCase();
    const fqn = entry.bean.fqn.toLowerCase();
    const beanName = (entry.bean.beanName ?? springBeanName(entry.bean.name)).toLowerCase();
    if (simple.includes(q) || fqn.includes(q) || beanName.includes(q)) {
      names.add(entry.bean.beanName ?? springBeanName(entry.bean.name));
      names.add(entry.bean.fqn);
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b)).slice(0, 20);
}

function formatServicesListText(data: ServicesListData): string {
  const lines = data.services.map(
    (r) => `${r.fqn} deps=${r.dependencyCount} consumers=${r.consumerCount}`,
  );
  return `${lines.join('\n')}\n`;
}

function formatServiceContextText(ctx: ServiceContextResult): string {
  const lines = [`${ctx.bean.fqn}`, 'dependencies:'];
  for (const d of ctx.dependencies) {
    lines.push(
      `  ${d.kind} ${d.declaredType} ${d.resolution} ${d.provenance.file}:${d.provenance.line}`,
    );
  }
  lines.push('consumers:');
  for (const c of ctx.knownConsumers) {
    lines.push(`  ${c.kind} ${c.label} ${c.provenance.file}:${c.provenance.line}`);
  }
  if (ctx.partialReasons.length) {
    lines.push('partial:', ...ctx.partialReasons.map((r) => `  ${r}`));
  }
  return `${lines.join('\n')}\n`;
}