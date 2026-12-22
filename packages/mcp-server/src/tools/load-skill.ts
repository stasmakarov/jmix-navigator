import {
  SCHEMA_VERSION,
  loadSkill,
  maskSecretsInString,
  type LoadSkillErrorCode,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface LoadSkillInput {
  id: string;
  file?: string;
  maxChars?: number;
}

export interface LoadSkillErrorData {
  id: string;
  file?: string;
  error: { code: LoadSkillErrorCode; message: string };
}

export interface LoadSkillData {
  id: string;
  name: string;
  description: string;
  path: string;
  file: string;
  content: string;
  truncated: boolean;
  availableFiles: string[];
  source: string;
  tags?: string[];
  version?: string;
  alwaysApply?: boolean;
  provenance: {
    file: string;
    line: number;
    confidence: string;
    extractor: string;
  };
}

export function runLoadSkill(
  snapshotView: SnapshotView,
  input: LoadSkillInput,
  workspaceRoot: string,
) {
  const id = input.id.trim();
  const loaded = loadSkill(workspaceRoot, id, {
    file: input.file,
    maxChars: input.maxChars,
  });

  if (!loaded.ok) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        id,
        file: input.file,
        error: { code: loaded.code, message: loaded.message },
      } satisfies LoadSkillErrorData,
    });
    return mcpToolError(envelope, `${loaded.code}: ${loaded.message}`, workspaceRoot);
  }

  const skill = loaded.skill;
  const content = maskSecretsInString(skill.content);
  const data: LoadSkillData = {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    path: skill.path,
    file: skill.file,
    content,
    truncated: skill.truncated,
    availableFiles: skill.availableFiles,
    source: skill.source,
    provenance: skill.provenance,
  };
  if (skill.tags) {
    data.tags = skill.tags;
  }
  if (skill.version) {
    data.version = skill.version;
  }
  if (skill.alwaysApply !== undefined) {
    data.alwaysApply = skill.alwaysApply;
  }

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: skill.truncated,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(envelope, content, workspaceRoot);
}
