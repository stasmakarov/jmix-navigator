import yaml from 'js-yaml';

import type { ParsedSkillMarkdown } from './types.js';

const FRONTMATTER_RE = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  return undefined;
}

function asTags(value: unknown): string[] | undefined {
  if (Array.isArray(value)) {
    const tags = value
      .map((item) => asNonEmptyString(item))
      .filter((item): item is string => item !== undefined);
    return tags.length > 0 ? tags : undefined;
  }
  if (typeof value === 'string') {
    const tags = value
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    return tags.length > 0 ? tags : undefined;
  }
  return undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const lowered = value.trim().toLowerCase();
    if (lowered === 'true') {
      return true;
    }
    if (lowered === 'false') {
      return false;
    }
  }
  return undefined;
}

function firstHeadingOrParagraph(body: string): string {
  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (heading?.[2]) {
      return heading[2].trim();
    }
  }

  const paragraph: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (paragraph.length > 0) {
        break;
      }
      continue;
    }
    if (/^#{1,6}\s+/.test(trimmed) || trimmed === '---') {
      continue;
    }
    paragraph.push(trimmed);
  }
  return paragraph.join(' ').slice(0, 500);
}

/**
 * Parse `SKILL.md` YAML frontmatter with a safe schema (no custom types / eval).
 * Missing or invalid frontmatter falls back to body-derived metadata.
 */
export function parseSkillMarkdown(raw: string, slug: string): ParsedSkillMarkdown {
  const match = FRONTMATTER_RE.exec(raw);
  if (!match) {
    return {
      name: slug,
      description: firstHeadingOrParagraph(raw) || undefined,
      body: raw,
      hadFrontmatter: false,
    };
  }

  const yamlText = match[1] ?? '';
  const body = raw.slice(match[0].length);
  let parsed: unknown;
  try {
    parsed = yaml.load(yamlText, { schema: yaml.DEFAULT_SCHEMA });
  } catch {
    return {
      name: slug,
      description: firstHeadingOrParagraph(body) || undefined,
      body,
      hadFrontmatter: true,
    };
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      name: slug,
      description: firstHeadingOrParagraph(body) || undefined,
      body,
      hadFrontmatter: true,
    };
  }

  const record = parsed as Record<string, unknown>;
  const name = asNonEmptyString(record.name) ?? slug;
  const description =
    asNonEmptyString(record.description) ?? (firstHeadingOrParagraph(body) || undefined);

  return {
    name,
    description,
    tags: asTags(record.tags),
    version: asNonEmptyString(record.version),
    alwaysApply: asBoolean(record.alwaysApply),
    body,
    hadFrontmatter: true,
  };
}

export function fallbackSkillDescription(parsed: ParsedSkillMarkdown): string {
  return parsed.description ?? '';
}
