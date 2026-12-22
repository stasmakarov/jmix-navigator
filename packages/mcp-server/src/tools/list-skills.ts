import { SCHEMA_VERSION, discoverSkills, type SkillCatalogEntry } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { paginateArray } from '../pagination.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface ListSkillsInput {
  query?: string;
  source?: string;
  limit?: number;
  cursor?: string;
}

export interface ListSkillsItem {
  id: string;
  name: string;
  description: string;
  path: string;
  source: string;
  files: string[];
  tags?: string[];
  version?: string;
  alwaysApply?: boolean;
  provenance: SkillCatalogEntry['provenance'];
}

export interface ListSkillsData {
  items: ListSkillsItem[];
  total: number;
  nextCursor: string | null;
}

function toListItem(entry: SkillCatalogEntry): ListSkillsItem {
  const item: ListSkillsItem = {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    path: entry.path,
    source: entry.source,
    files: entry.files,
    provenance: entry.provenance,
  };
  if (entry.tags) {
    item.tags = entry.tags;
  }
  if (entry.version) {
    item.version = entry.version;
  }
  if (entry.alwaysApply !== undefined) {
    item.alwaysApply = entry.alwaysApply;
  }
  return item;
}

function matchesQuery(entry: SkillCatalogEntry, query: string): boolean {
  const needle = query.toLowerCase();
  return (
    entry.id.toLowerCase().includes(needle) ||
    entry.name.toLowerCase().includes(needle) ||
    entry.description.toLowerCase().includes(needle)
  );
}

export function runListSkills(
  snapshotView: SnapshotView,
  input: ListSkillsInput,
  workspaceRoot: string,
) {
  const query = input.query?.trim() ?? '';
  const source = input.source?.trim() ?? '';

  let skills = discoverSkills(workspaceRoot);
  if (source) {
    skills = skills.filter((skill) => skill.source === source);
  }
  if (query) {
    skills = skills.filter((skill) => matchesQuery(skill, query));
  }

  const items = skills.map(toListItem);
  const paged = paginateArray(
    items,
    snapshotView.modelRevision,
    {
      tool: 'list_skills',
      filters: {
        query: query || null,
        source: source || null,
      },
    },
    {
      limit: input.limit,
      cursor: input.cursor,
    },
  );

  if (paged.cursorError) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        items: [],
        total: items.length,
        nextCursor: null,
      } satisfies ListSkillsData,
    });
    return mcpToolError(envelope, paged.cursorError, workspaceRoot);
  }

  const data: ListSkillsData = {
    items: paged.page.items,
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

  const lines = [`list_skills: ${paged.page.items.length} of ${paged.page.total} skill(s)`];
  if (paged.page.truncated) {
    lines.push('(more pages available; pass nextCursor)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}
