import { EffectiveConfigError, resolveEffectiveConfig, SCHEMA_VERSION } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { paginateArray } from '../pagination.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface GetEffectiveConfigInput {
  profiles?: string[];
  profile?: string;
  module?: string;
  keyPrefix?: string;
  maskSecrets?: boolean;
  limit?: number;
  cursor?: string;
}

export interface GetEffectiveConfigData {
  mode: 'staticPreview';
  partial: boolean;
  moduleId: string;
  moduleName: string;
  orderedProfiles: string[];
  expandedProfiles: string[];
  properties: unknown[];
  unresolvedPlaceholders: unknown[];
  unknownSources: string[];
  activeBeans: unknown[];
  inactiveBeans: unknown[];
  maskingPolicy: unknown;
  total: number;
  nextCursor: string | null;
}

export async function runGetEffectiveConfig(
  snapshotView: SnapshotView,
  input: GetEffectiveConfigInput,
  workspaceRoot: string,
) {
  let resolved;
  try {
    resolved = await resolveEffectiveConfig(snapshotView.scan, {
      workspaceRoot,
      profiles: input.profiles,
      profile: input.profile,
      moduleName: input.module,
      moduleId: input.module?.startsWith('module:') ? input.module : undefined,
      keyPrefix: input.keyPrefix,
      maskSecrets: input.maskSecrets,
    });
  } catch (err) {
    const message = err instanceof EffectiveConfigError ? err.message : String(err);
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, message, workspaceRoot);
  }

  const paged = paginateArray(resolved.properties, snapshotView.modelRevision, {
    tool: 'get_effective_config',
    filters: {
      module: input.module ?? null,
      profiles: input.profiles ?? null,
      profile: input.profile ?? null,
      keyPrefix: input.keyPrefix ?? null,
      maskSecrets: input.maskSecrets !== false,
    },
  }, {
    limit: input.limit,
    cursor: input.cursor,
  });

  if (paged.cursorError) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        mode: resolved.mode,
        partial: resolved.partial,
        moduleId: resolved.moduleId,
        moduleName: resolved.moduleName,
        orderedProfiles: resolved.orderedProfiles,
        expandedProfiles: resolved.expandedProfiles,
        properties: [],
        unresolvedPlaceholders: resolved.unresolvedPlaceholders,
        unknownSources: resolved.unknownSources,
        activeBeans: resolved.activeBeans,
        inactiveBeans: resolved.inactiveBeans,
        maskingPolicy: resolved.maskingPolicy,
        total: resolved.properties.length,
        nextCursor: null,
      } satisfies GetEffectiveConfigData,
    });
    return mcpToolError(envelope, paged.cursorError, workspaceRoot);
  }

  const data: GetEffectiveConfigData = {
    mode: resolved.mode,
    partial: resolved.partial,
    moduleId: resolved.moduleId,
    moduleName: resolved.moduleName,
    orderedProfiles: resolved.orderedProfiles,
    expandedProfiles: resolved.expandedProfiles,
    properties: paged.page.items,
    unresolvedPlaceholders: resolved.unresolvedPlaceholders,
    unknownSources: resolved.unknownSources,
    activeBeans: resolved.activeBeans,
    inactiveBeans: resolved.inactiveBeans,
    maskingPolicy: resolved.maskingPolicy,
    total: paged.page.total,
    nextCursor: paged.page.nextCursor,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: paged.page.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `get_effective_config: ${paged.page.items.length} of ${paged.page.total} propert(ies); mode=${resolved.mode}`,
    `profiles=${resolved.expandedProfiles.join(',')}`,
  ];
  if (resolved.partial) {
    lines.push('(partial static preview — see unknownSources)');
  }
  if (paged.page.truncated) {
    lines.push('(more pages available; pass nextCursor)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}