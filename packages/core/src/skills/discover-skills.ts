import fs from 'node:fs';
import path from 'node:path';

import { loadCursorIgnoreRules } from '../context/cursorignore.js';
import { fallbackSkillDescription, parseSkillMarkdown } from './frontmatter.js';
import {
  isBinaryFile,
  isHiddenName,
  isIgnoredLogicalOrReal,
  isIgnoredPathChain,
  isSafeSkillSlug,
  isStrictlyInsideDirectory,
  listDirNames,
  readUtf8File,
  realpathIfExists,
  resolveConfinedRealPath,
  resolveWorkspaceRoot,
  toSafeWorkspaceRelative,
} from './safe-fs.js';
import {
  SKILL_SOURCE_DIRS,
  type SkillCatalogEntry,
  type SkillProvenance,
  type SkillSource,
} from './types.js';

function skillProvenance(skillMdRel: string): SkillProvenance {
  return {
    file: skillMdRel,
    line: 1,
    confidence: 'explicit',
    extractor: 'skills/catalog',
  };
}

function listHelperFiles(
  skillDirAbs: string,
  skillDirReal: string,
  workspaceReal: string,
  rules: ReturnType<typeof loadCursorIgnoreRules>,
): string[] {
  const files: string[] = [];
  const visitedDirs = new Set<string>();

  const walk = (logicalDirAbs: string, logicalRelPrefix: string): void => {
    const dirReal = realpathIfExists(logicalDirAbs);
    if (!dirReal || visitedDirs.has(dirReal)) {
      return;
    }
    if (!isStrictlyInsideDirectory(dirReal, skillDirReal) && dirReal !== skillDirReal) {
      return;
    }
    visitedDirs.add(dirReal);

    for (const name of listDirNames(logicalDirAbs)) {
      if (isHiddenName(name)) {
        continue;
      }
      const childLogicalAbs = path.join(logicalDirAbs, name);
      const childLogicalRel = logicalRelPrefix ? `${logicalRelPrefix}/${name}` : name;
      const real = resolveConfinedRealPath(childLogicalAbs, skillDirReal, workspaceReal);
      if (!real) {
        continue;
      }
      if (isIgnoredPathChain(skillDirAbs, childLogicalRel, workspaceReal, rules)) {
        continue;
      }

      let realStat: fs.Stats;
      try {
        realStat = fs.statSync(real);
      } catch {
        continue;
      }

      if (realStat.isDirectory()) {
        if (!isStrictlyInsideDirectory(real, skillDirReal)) {
          continue;
        }
        walk(childLogicalAbs, childLogicalRel);
        continue;
      }

      if (!realStat.isFile()) {
        continue;
      }
      if (childLogicalRel === 'SKILL.md') {
        continue;
      }
      if (!isStrictlyInsideDirectory(real, skillDirReal)) {
        continue;
      }
      if (isBinaryFile(real)) {
        continue;
      }
      files.push(childLogicalRel);
    }
  };

  walk(skillDirAbs, '');
  files.sort((a, b) => a.localeCompare(b));
  return files;
}

function readSkillEntry(
  workspaceReal: string,
  source: SkillSource,
  sourceAbs: string,
  sourceReal: string,
  slug: string,
  rules: ReturnType<typeof loadCursorIgnoreRules>,
): SkillCatalogEntry | null {
  if (!isSafeSkillSlug(slug) || isHiddenName(slug)) {
    return null;
  }

  const skillDirAbs = path.join(sourceAbs, slug);
  const skillDirRel = toSafeWorkspaceRelative(skillDirAbs, workspaceReal);
  if (!skillDirRel) {
    return null;
  }

  const skillDirReal = realpathIfExists(skillDirAbs);
  if (!skillDirReal) {
    return null;
  }
  if (!isStrictlyInsideDirectory(skillDirReal, sourceReal)) {
    return null;
  }
  if (!isStrictlyInsideDirectory(skillDirReal, workspaceReal)) {
    return null;
  }
  if (isIgnoredLogicalOrReal(skillDirAbs, skillDirReal, workspaceReal, rules)) {
    return null;
  }

  let dirStat: fs.Stats;
  try {
    dirStat = fs.statSync(skillDirReal);
  } catch {
    return null;
  }
  if (!dirStat.isDirectory()) {
    return null;
  }

  const skillMdAbs = path.join(skillDirAbs, 'SKILL.md');
  const skillMdReal = resolveConfinedRealPath(skillMdAbs, skillDirReal, workspaceReal);
  if (!skillMdReal || !isStrictlyInsideDirectory(skillMdReal, skillDirReal)) {
    return null;
  }
  if (isIgnoredPathChain(skillDirAbs, 'SKILL.md', workspaceReal, rules)) {
    return null;
  }

  let mdStat: fs.Stats;
  try {
    mdStat = fs.statSync(skillMdReal);
  } catch {
    return null;
  }
  if (!mdStat.isFile()) {
    return null;
  }

  const skillMdRel = toSafeWorkspaceRelative(skillMdAbs, workspaceReal);
  if (!skillMdRel) {
    return null;
  }

  const raw = readUtf8File(skillMdReal);
  if (raw === null) {
    return null;
  }

  const parsed = parseSkillMarkdown(raw, slug);
  const files = listHelperFiles(skillDirAbs, skillDirReal, workspaceReal, rules);

  const entry: SkillCatalogEntry = {
    id: slug,
    name: parsed.name ?? slug,
    description: fallbackSkillDescription(parsed),
    path: skillMdRel,
    source,
    files,
    provenance: skillProvenance(skillMdRel),
  };
  if (parsed.tags) {
    entry.tags = parsed.tags;
  }
  if (parsed.version) {
    entry.version = parsed.version;
  }
  if (parsed.alwaysApply !== undefined) {
    entry.alwaysApply = parsed.alwaysApply;
  }
  return entry;
}

/**
 * Discover workspace skills. Later sources never override an earlier slug:
 * `.cursor/skills` > `.claude/skills` > `.agents/skills` > `skills`.
 */
export function discoverSkills(workspaceRoot: string): SkillCatalogEntry[] {
  const workspaceReal = resolveWorkspaceRoot(workspaceRoot);
  const rules = loadCursorIgnoreRules(workspaceReal);
  const byId = new Map<string, SkillCatalogEntry>();

  for (const source of SKILL_SOURCE_DIRS) {
    const sourceAbs = path.join(workspaceReal, source);
    const sourceReal = realpathIfExists(sourceAbs);
    if (!sourceReal) {
      continue;
    }
    if (!isStrictlyInsideDirectory(sourceReal, workspaceReal) && sourceReal !== workspaceReal) {
      continue;
    }
    if (isIgnoredLogicalOrReal(sourceAbs, sourceReal, workspaceReal, rules)) {
      continue;
    }

    let sourceStat: fs.Stats;
    try {
      sourceStat = fs.statSync(sourceReal);
    } catch {
      continue;
    }
    if (!sourceStat.isDirectory()) {
      continue;
    }

    for (const slug of listDirNames(sourceAbs)) {
      if (byId.has(slug)) {
        continue;
      }
      const entry = readSkillEntry(
        workspaceReal,
        source,
        sourceAbs,
        sourceReal,
        slug,
        rules,
      );
      if (entry) {
        byId.set(slug, entry);
      }
    }
  }

  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function findSkillById(
  workspaceRoot: string,
  id: string,
): SkillCatalogEntry | undefined {
  return discoverSkills(workspaceRoot).find((skill) => skill.id === id);
}
