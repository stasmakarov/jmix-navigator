import { createHash } from 'node:crypto';

import { JMIX_TASKS_RULE_GENERATOR_ID } from './constants.js';

const GENERATOR_LINE_RE =
  /<!--\s*jmix-navigator generator:\s*([^\s]+)\s+hash:([a-f0-9]+)\s*-->/i;

export function buildJmixTasksRuleBody(tasksDir: string): string {
  return `Файлы в \`${tasksDir}/\` не меняй, кроме секции \`## Итог\` своего задания. В конце работы допиши туда PR, коммиты, сделанное и \`- [ ]\` для всего недоделанного или замеченного по ходу.
`;
}

export function buildJmixTasksRuleFile(tasksDir: string): string {
  const body = buildJmixTasksRuleBody(tasksDir).trimEnd();
  const hash = contentHash(body);
  return `---
description: Jmix task journal — agent may edit only ## Итог in task files
alwaysApply: false
---

${body}

<!-- jmix-navigator generator: ${JMIX_TASKS_RULE_GENERATOR_ID} hash:${hash} -->
`;
}

export function contentHash(bodyWithoutGeneratorComment: string): string {
  return createHash('sha256').update(bodyWithoutGeneratorComment.trimEnd()).digest('hex').slice(0, 16);
}

export type RuleOverwriteDecision =
  | { action: 'write' }
  | { action: 'abort'; reason: 'user_modified' | 'missing_frontmatter' };

export function decideRuleOverwrite(existingContent: string | undefined, tasksDir: string): RuleOverwriteDecision {
  if (existingContent === undefined || existingContent.trim() === '') {
    return { action: 'write' };
  }
  const match = existingContent.match(GENERATOR_LINE_RE);
  if (!match) {
    return { action: 'abort', reason: 'user_modified' };
  }
  const generatorId = match[1];
  const recordedHash = match[2];
  if (generatorId !== JMIX_TASKS_RULE_GENERATOR_ID) {
    return { action: 'abort', reason: 'user_modified' };
  }
  const bodyInFile = extractRuleBodyFromFile(existingContent);
  const actualHash = contentHash(bodyInFile);
  if (actualHash !== recordedHash) {
    return { action: 'abort', reason: 'user_modified' };
  }
  return { action: 'write' };
}

export function stripGeneratorComment(content: string): string {
  return content.replace(/\n?<!-- jmix-navigator generator:[\s\S]*?-->\s*$/i, '').trimEnd();
}

function extractRuleBodyFromFile(content: string): string {
  const withoutGenerator = stripGeneratorComment(content);
  const fmMatch = withoutGenerator.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/);
  if (!fmMatch) {
    return withoutGenerator.trim();
  }
  return fmMatch[1]!.trim();
}