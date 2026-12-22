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
const PR_MARKER_RE = /PR:/i;
const COMMITS_MARKER_RE = /Коммиты:/i;
const COMMITS_VALUE_RE = /Коммиты:\s*(.*)$/i;
const URL_RE = /https?:\/\/[^\s<>)]+/g;
const COMMIT_HASH_RE = /\b[0-9a-f]{7,40}\b/gi;
const FEATURE_BRANCH_IN_BACKTICK_RE = /`(feature\/[A-Za-z0-9._/-]+)`/g;

/** 1-based line number at a character offset in the original file text. */
export function oneBasedLineAt(fileText: string, charIndex: number): number {
  return fileText.slice(0, charIndex).split(/\r?\n/).length;
}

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
  FEATURE_BRANCH_IN_BACKTICK_RE.lastIndex = 0;
  while ((match = FEATURE_BRANCH_IN_BACKTICK_RE.exec(body)) !== null) {
    const candidate = match[1]?.trim();
    if (candidate && !/\s/.test(candidate)) {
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

function extractUrlsFromLine(line: string): string[] {
  const urls = line.match(URL_RE) ?? [];
  return [...urls];
}

function extractCommitHashesFromLine(line: string): string[] {
  const valueMatch = COMMITS_VALUE_RE.exec(line);
  const slice = valueMatch?.[1] ?? line;
  const hashes = slice.match(COMMIT_HASH_RE) ?? [];
  return hashes.map((h) => h.toLowerCase());
}

function lineHasPrMarker(line: string): boolean {
  return PR_MARKER_RE.test(line);
}

function lineHasCommitsMarker(line: string): boolean {
  return COMMITS_MARKER_RE.test(line);
}

function iterateSegmentLines(
  fileText: string,
  segmentStart: number,
  segmentEnd: number,
  onLine: (lineContent: string, lineStartOffset: number) => void,
): void {
  let offset = segmentStart;
  while (offset < segmentEnd) {
    const lineStart = offset;
    let lineEnd = fileText.indexOf('\n', offset);
    if (lineEnd === -1 || lineEnd > segmentEnd) {
      lineEnd = segmentEnd;
    }
    let content = fileText.slice(offset, lineEnd);
    if (content.endsWith('\r')) {
      content = content.slice(0, -1);
    }
    onLine(content, lineStart);
    if (lineEnd >= segmentEnd) {
      break;
    }
    offset = lineEnd + 1;
  }
}

function extractOutcomeSection(fileText: string, body: string, bodyStartOffset: number): TaskOutcomeSection {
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

  const sectionStartInBody = headingMatch.index + headingMatch[0].length;
  const afterHeading = body.slice(sectionStartInBody);
  const nextSection = NEXT_SECTION_RE.exec(afterHeading);
  const sectionEndInBody =
    nextSection && nextSection.index !== undefined
      ? sectionStartInBody + nextSection.index
      : body.length;

  const segmentStart = bodyStartOffset + sectionStartInBody;
  const segmentEnd = bodyStartOffset + sectionEndInBody;

  const prUrls: string[] = [];
  const commitHashes: string[] = [];
  const checked: TaskChecklistItem[] = [];
  const openTails: TaskChecklistItem[] = [];
  const bodyLines: string[] = [];

  iterateSegmentLines(fileText, segmentStart, segmentEnd, (lineContent, lineStartOffset) => {
    const trimmed = lineContent.trim();
    const lineNumber = oneBasedLineAt(fileText, lineStartOffset);

    if (!trimmed) {
      return;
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
      return;
    }

    let parsedStructured = false;
    if (lineHasPrMarker(trimmed)) {
      for (const url of extractUrlsFromLine(trimmed)) {
        prUrls.push(url);
      }
      parsedStructured = true;
    }
    if (lineHasCommitsMarker(trimmed)) {
      for (const hash of extractCommitHashesFromLine(trimmed)) {
        commitHashes.push(hash);
      }
      parsedStructured = true;
    }
    if (parsedStructured) {
      return;
    }

    bodyLines.push(trimmed);
  });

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
  let bodyStartOffset = 0;

  if (fmMatch) {
    frontmatter = parseFrontmatterYaml(fmMatch[1] ?? '');
    body = normalized.slice(fmMatch[0].length);
    bodyStartOffset = fmMatch[0].length;
  } else {
    body = normalized;
  }

  const branch = resolveBranch(frontmatter, body);
  const title = extractTitle(body, relativeFile);
  const outcome = extractOutcomeSection(normalized, body, bodyStartOffset);

  return {
    relativeFile,
    title,
    frontmatter,
    branch,
    body,
    outcome,
  };
}