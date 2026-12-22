import fs from 'node:fs';
import path from 'node:path';

import { loadCursorIgnoreRules } from '../context/cursorignore.js';
import { parseSkillMarkdown } from './frontmatter.js';
import { findSkillById } from './discover-skills.js';
import {
  isBinaryFile,
  isIgnoredLogicalOrReal,
  isIgnoredPathChain,
  isSafeSkillSlug,
  isStrictlyInsideDirectory,
  normalizeSkillRelativeFile,
  readUtf8File,
  realpathIfExists,
  resolveConfinedRealPath,
  resolveWorkspaceRoot,
  toSafeWorkspaceRelative,
} from './safe-fs.js';
import type {
  LoadSkillErrorCode,
  LoadSkillOptions,
  LoadSkillResult,
  LoadedSkill,
} from './types.js';

function fail(code: LoadSkillErrorCode, message: string): LoadSkillResult {
  return { ok: false, code, message };
}

function truncateContent(
  content: string,
  maxChars: number | undefined,
): { content: string; truncated: boolean } {
  if (maxChars === undefined) {
    return { content, truncated: false };
  }
  if (content.length <= maxChars) {
    return { content, truncated: false };
  }
  return { content: content.slice(0, maxChars), truncated: true };
}

/**
 * Load a skill body or a helper file. Paths in the result are workspace-relative
 * POSIX; traversal and symlink escapes are rejected.
 */
export function loadSkill(
  workspaceRoot: string,
  id: string,
  options?: LoadSkillOptions,
): LoadSkillResult {
  const skillId = id.trim();
  if (!skillId) {
    return fail('INVALID_ARGUMENT', 'Skill id is required');
  }
  if (!isSafeSkillSlug(skillId)) {
    return fail('INVALID_ARGUMENT', 'Skill id must be a directory slug without path segments');
  }

  if (options?.maxChars !== undefined) {
    if (!Number.isInteger(options.maxChars) || options.maxChars < 1) {
      return fail('INVALID_ARGUMENT', 'maxChars must be a positive integer');
    }
  }

  let relativeFile = 'SKILL.md';
  if (options?.file !== undefined) {
    const normalized = normalizeSkillRelativeFile(options.file);
    if (!normalized) {
      return fail(
        'INVALID_ARGUMENT',
        'file must be a relative path inside the skill directory',
      );
    }
    relativeFile = normalized;
  }

  const workspaceReal = resolveWorkspaceRoot(workspaceRoot);
  const entry = findSkillById(workspaceReal, skillId);
  if (!entry) {
    return fail('NOT_FOUND', `No skill matched id "${skillId}"`);
  }

  const sourceAbs = path.join(workspaceReal, entry.source);
  const sourceReal = realpathIfExists(sourceAbs);
  if (!sourceReal) {
    return fail('NOT_FOUND', `No skill matched id "${skillId}"`);
  }

  const skillDirRel = entry.path.replace(/\/SKILL\.md$/, '');
  const skillDirAbs = path.join(workspaceReal, skillDirRel);
  const skillDirReal = realpathIfExists(skillDirAbs);
  if (!skillDirReal) {
    return fail('NOT_FOUND', `No skill matched id "${skillId}"`);
  }
  if (!isStrictlyInsideDirectory(skillDirReal, sourceReal)) {
    return fail('NOT_FOUND', `No skill matched id "${skillId}"`);
  }

  const rules = loadCursorIgnoreRules(workspaceReal);
  if (
    isIgnoredLogicalOrReal(sourceAbs, sourceReal, workspaceReal, rules) ||
    isIgnoredLogicalOrReal(skillDirAbs, skillDirReal, workspaceReal, rules)
  ) {
    return fail('NOT_FOUND', `No skill matched id "${skillId}"`);
  }

  const targetAbs = path.join(skillDirAbs, ...relativeFile.split('/'));
  const targetReal = resolveConfinedRealPath(targetAbs, skillDirReal, workspaceReal);
  if (!targetReal || !isStrictlyInsideDirectory(targetReal, skillDirReal)) {
    const joined = path.resolve(targetAbs);
    const skillResolved = path.resolve(skillDirAbs);
    const rel = path.relative(skillResolved, joined);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      return fail(
        'INVALID_ARGUMENT',
        'file must be a relative path inside the skill directory',
      );
    }
    try {
      fs.lstatSync(targetAbs);
      return fail(
        'INVALID_ARGUMENT',
        'file must be a relative path inside the skill directory',
      );
    } catch {
      return fail('NOT_FOUND', `Skill file "${relativeFile}" was not found`);
    }
  }

  if (isIgnoredPathChain(skillDirAbs, relativeFile, workspaceReal, rules)) {
    return fail('NOT_FOUND', `Skill file "${relativeFile}" was not found`);
  }

  const loadedRepoRel = toSafeWorkspaceRelative(targetAbs, workspaceReal);
  if (!loadedRepoRel) {
    return fail('INVALID_ARGUMENT', 'file must stay inside the workspace skill directory');
  }

  if (isBinaryFile(targetReal)) {
    return fail('INVALID_ARGUMENT', `Skill file "${relativeFile}" is not a readable text file`);
  }

  const raw = readUtf8File(targetReal);
  if (raw === null) {
    return fail('NOT_FOUND', `Skill file "${relativeFile}" was not found`);
  }

  let content = raw;
  if (relativeFile === 'SKILL.md') {
    content = parseSkillMarkdown(raw, entry.id).body;
  }

  const truncated = truncateContent(content, options?.maxChars);
  const availableFiles = ['SKILL.md', ...entry.files];

  const skill: LoadedSkill = {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    path: entry.path,
    file: relativeFile,
    content: truncated.content,
    truncated: truncated.truncated,
    availableFiles,
    source: entry.source,
    provenance: {
      file: loadedRepoRel,
      line: 1,
      confidence: 'explicit',
      extractor: 'skills/catalog',
    },
  };
  if (entry.tags) {
    skill.tags = entry.tags;
  }
  if (entry.version) {
    skill.version = entry.version;
  }
  if (entry.alwaysApply !== undefined) {
    skill.alwaysApply = entry.alwaysApply;
  }

  return { ok: true, skill };
}
