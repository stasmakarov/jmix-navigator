import {
  buildServicesIndex,
  getServiceContext,
  SCHEMA_VERSION,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface GetServiceContextInput {
  bean: string;
}

export interface GetServiceContextData {
  bean: string;
  status: 'ok' | 'not_found';
  dependencies?: unknown[];
  knownConsumers?: unknown[];
  partialReasons?: string[];
  beanId?: string;
  fqn?: string;
  candidates?: string[];
}

function springBeanName(className: string): string {
  if (!className) {
    return className;
  }
  return className.charAt(0).toLowerCase() + className.slice(1);
}

function findCandidates(index: ReturnType<typeof buildServicesIndex>, query: string): string[] {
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

export function runGetServiceContext(
  snapshotView: SnapshotView,
  input: GetServiceContextInput,
  workspaceRoot: string,
) {
  const bean = input.bean.trim();
  if (!bean) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, 'get_service_context requires a non-empty bean', workspaceRoot);
  }

  const index = buildServicesIndex(workspaceRoot, snapshotView.scan, {
    respectCursorIgnore: true,
  });
  const ctx = getServiceContext(index, bean);

  if (!ctx) {
    const candidates = findCandidates(index, bean);
    const data: GetServiceContextData = {
      bean,
      status: 'not_found',
      candidates,
    };
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data,
    });
    const hint =
      candidates.length > 0 ? ` Candidates: ${candidates.slice(0, 5).join(', ')}` : '';
    return mcpToolError(
      envelope,
      `No service matched bean "${bean}".${hint}`,
      workspaceRoot,
    );
  }

  const data: GetServiceContextData = {
    bean: ctx.bean.beanName ?? springBeanName(ctx.bean.name),
    status: 'ok',
    beanId: ctx.bean.id,
    fqn: ctx.bean.fqn,
    dependencies: ctx.dependencies,
    knownConsumers: ctx.knownConsumers,
    partialReasons: ctx.partialReasons,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: false,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(
    envelope,
    `get_service_context: ${ctx.bean.fqn} (${ctx.dependencies.length} dependency/ies, ${ctx.knownConsumers.length} consumer(s))`,
    workspaceRoot,
  );
}