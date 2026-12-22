import path from 'node:path';
import yaml from 'js-yaml';

import type {
  ParsedTaskDocument,
  TaskChecklistItem,
  TaskFrontmatter,
  TaskManualStatus,
  TaskOutcomeSection,
} from './types.js';

const FRONTMATTER_RE = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const TITLE_H1_RE = /^#\s+(.+?)\s*$/m;
const OUTCOME_HEADING_RE = /^##\s+итог\s*$/im;
const NEXT_SECTION_RE = /^##\s+/m;
const CHECKLIST_RE = /^- \[([ xX])\]\s*(.*)$/;
const PR_LINE_RE = /^PR:\s*(.+)$/i;
const COMMITS_LINE_RE = /^Коммиты:\s*(.+)$/i;
const URL_RE = /https?:\/\/[^\s<>)]+/g;
const COMMIT_HASH_RE = /\b[0-9a-f]{7,40}\b/gi;
const BACKTICK_RE = /`([^`\n]+)`/g;

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function asManualStatus(value: unknown): TaskManualStatus | undefined {
  const s = asNonEmptyString(value)?.toLowerCase();
  if (s === 'dropped' || s === 'hold') {
    return s;
  }
  return undefined;
}

function parseFrontmatterYaml(yamlText: string): TaskFrontmatter {
  let parsed: unknown;
  try {
    parsed = yaml.load(yamlText, { schema: yaml.DEFAULT_SCHEMA });
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  const record = parsed as Record<string, unknown>;
  return {
    branch: asNonEmptyString(record.branch),
    base: asNonEmptyString(record.base),
    parent: asNonEmptyString(record.parent),
    status: asManualStatus(record.status),
  };
}

function extractTitle(body: string, relativeFile: string): string {
  const m = TITLE_H1_RE.exec(body);
  if (m?.[1]) {
    return m[1].trim();
  }
  return path.basename(relativeFile, '.md');
}

function inferBranchFromBody(body: string): string | undefined {
  let match: RegExpExecArray | null;
  BACKTICK_RE.lastIndex = 0;
  while ((match = BACKTICK_RE.exec(body)) !== null) {
    const candidate = match[1]?.trim();
    if (!candidate || /\s/.test(candidate)) {
      continue;
    }
    if (candidate.includes('/')) {
      return candidate;
    }
  }
  return undefined;
}

function resolveBranch(frontmatter: TaskFrontmatter, body: string): string | undefined {
  if (frontmatter.branch) {
    return frontmatter.branch;
  }
  return inferBranchFromBody(body);
}

function extractOutcomeSection(body: string, frontmatterLineCount: number): TaskOutcomeSection {
  const headingMatch = OUTCOME_HEADING_RE.exec(body);
  if (!headingMatch || headingMatch.index === undefined) {
    return {
      prUrls: [],
      commitHashes: [],
      checked: [],
      openTails: [],
      bodyText: '',
      outcomeEmpty: true,
      hasOutcomeSection: false,
    };
  }

  const sectionStart = headingMatch.index + headingMatch[0].length;
  const afterHeading = body.slice(sectionStart);
  const nextSection = NEXT_SECTION_RE.exec(afterHeading);
  const sectionText = nextSection ? afterHeading.slice(0, nextSection.index) : afterHeading;

  const lines = sectionText.split(/\r?\n/);
  const prUrls: string[] = [];
  const commitHashes: string[] = [];
  const checked: TaskChecklistItem[] = [];
  const openTails: TaskChecklistItem[] = [];
  const bodyLines: string[] = [];

  const linesBeforeSectionInBody = body.slice(0, sectionStart).split(/\r?\n/).length;
  const lineBase = frontmatterLineCount + linesBeforeSectionInBody;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    const lineNumber = lineBase + i + 1;

    if (!trimmed) {
      continue;
    }

    const prLine = PR_LINE_RE.exec(trimmed);
    if (prLine?.[1]) {
      const urls = prLine[1].match(URL_RE) ?? [];
      for (const url of urls) {
        prUrls.push(url);
      }
      continue;
    }

    const commitsLine = COMMITS_LINE_RE.exec(trimmed);
    if (commitsLine?.[1]) {
      const hashes = commitsLine[1].match(COMMIT_HASH_RE) ?? [];
      for (const hash of hashes) {
        commitHashes.push(hash.toLowerCase());
      }
      continue;
    }

    const checklist = CHECKLIST_RE.exec(trimmed);
    if (checklist) {
      const isChecked = (checklist[1] ?? '').toLowerCase() === 'x';
      const text = (checklist[2] ?? '').trim();
      const item = { line: lineNumber, text };
      if (isChecked) {
        checked.push(item);
      } else {
        openTails.push(item);
      }
      continue;
    }

    bodyLines.push(trimmed);
  }

  const bodyText = bodyLines.join('\n').trim();
  const outcomeEmpty =
    prUrls.length === 0 &&
    commitHashes.length === 0 &&
    checked.length === 0 &&
    openTails.length === 0 &&
    bodyText.length === 0;

  return {
    prUrls,
    commitHashes,
    checked,
    openTails,
    bodyText,
    outcomeEmpty,
    hasOutcomeSection: true,
  };
}

/**
 * Parse a task markdown file (frontmatter, title, branch, ## Итог).
 * `relativeFile` must be a workspace-relative POSIX path (used for title fallback).
 */
export function parseTaskMarkdown(relativeFile: string, raw: string): ParsedTaskDocument {
  const normalized = raw.replace(/^\uFEFF/, '');
  const fmMatch = FRONTMATTER_RE.exec(normalized);

  let frontmatter: TaskFrontmatter = {};
  let body: string;
  let frontmatterLineCount = 0;

  if (fmMatch) {
    frontmatter = parseFrontmatterYaml(fmMatch[1] ?? '');
    body = normalized.slice(fmMatch[0].length);
    frontmatterLineCount = fmMatch[0].split(/\r?\n/).length;
  } else {
    body = normalized;
  }

  const branch = resolveBranch(frontmatter, body);
  const title = extractTitle(body, relativeFile);
  const outcome = extractOutcomeSection(body, frontmatterLineCount);

  return {
    relativeFile,
    title,
    frontmatter,
    branch,
    body,
    outcome,
  };
}