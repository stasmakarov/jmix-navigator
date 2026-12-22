import { createHash } from 'node:crypto';

import { JMIX_TASKS_RULE_GENERATOR_ID } from './constants.js';

const GENERATOR_LINE_RE =
  /<!--\s*jmix-navigator generator:\s*([^\s]+)\s+hash:([a-f0-9]+)\s*-->/i;

export function buildJmixTasksRuleBody(tasksDir: string): string {
  return `Файлы в \`${tasksDir}/\` не меняй, кроме секции \`## Итог\` своего задания. В конце работы допиши туда PR, коммиты, сделанное и \`- [ ]\` для всего недоделанного или замеченного по ходу.
`;
}

/** File text used for generator hash: full content except the generator marker line. */
export function ruleFileContentForHash(fileContent: string): string {
  return stripGeneratorComment(fileContent).trimEnd();
}

export function contentHash(text: string): string {
  return createHash('sha256').update(text.trimEnd()).digest('hex').slice(0, 16);
}

function ruleFileWithoutMarker(tasksDir: string): string {
  const body = buildJmixTasksRuleBody(tasksDir).trimEnd();
  return `---
description: Jmix task journal — agent may edit only ## Итог in task files
alwaysApply: false
---

${body}
`;
}

export function buildJmixTasksRuleFile(tasksDir: string): string {
  const withoutMarker = ruleFileWithoutMarker(tasksDir);
  const hash = contentHash(ruleFileContentForHash(withoutMarker));
  return `${withoutMarker}

<!-- jmix-navigator generator: ${JMIX_TASKS_RULE_GENERATOR_ID} hash:${hash} -->
`;
}

export type RuleOverwriteDecision =
  | { action: 'write' }
  | { action: 'abort'; reason: 'user_modified' | 'missing_frontmatter' };

export function decideRuleOverwrite(existingContent: string | undefined): RuleOverwriteDecision {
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
  const actualHash = contentHash(ruleFileContentForHash(existingContent));
  if (actualHash !== recordedHash) {
    return { action: 'abort', reason: 'user_modified' };
  }
  return { action: 'write' };
}

export function stripGeneratorComment(content: string): string {
  return content.replace(/\n?<!-- jmix-navigator generator:[\s\S]*?-->\s*$/i, '').trimEnd();
}