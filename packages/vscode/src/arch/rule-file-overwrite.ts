import { createHash } from 'node:crypto';

const GENERATOR_LINE_RE =
  /<!--\s*jmix-navigator generator:\s*([^\s]+)\s+hash:([a-f0-9]+)\s*-->/i;

export function contentHash(text: string): string {
  return createHash('sha256').update(text.trimEnd()).digest('hex').slice(0, 16);
}

export function stripGeneratorComment(content: string): string {
  return content.replace(/\n?<!-- jmix-navigator generator:[\s\S]*?-->\s*$/i, '').trimEnd();
}

export function ruleFileContentForHash(fileContent: string): string {
  return stripGeneratorComment(fileContent).trimEnd();
}

export type RuleOverwriteDecision =
  | { action: 'write' }
  | { action: 'abort'; reason: 'user_modified' | 'missing_frontmatter' };

export function decideManagedRuleOverwrite(
  existingContent: string | undefined,
  generatorId: string,
): RuleOverwriteDecision {
  if (existingContent === undefined || existingContent.trim() === '') {
    return { action: 'write' };
  }
  const match = existingContent.match(GENERATOR_LINE_RE);
  if (!match) {
    return { action: 'abort', reason: 'user_modified' };
  }
  if (match[1] !== generatorId) {
    return { action: 'abort', reason: 'user_modified' };
  }
  const recordedHash = match[2]!;
  const actualHash = contentHash(ruleFileContentForHash(existingContent));
  if (actualHash !== recordedHash) {
    return { action: 'abort', reason: 'user_modified' };
  }
  return { action: 'write' };
}

export function attachGeneratorMarker(body: string, generatorId: string): string {
  const hash = contentHash(ruleFileContentForHash(body));
  return `${body.trimEnd()}

<!-- jmix-navigator generator: ${generatorId} hash:${hash} -->
`;
}