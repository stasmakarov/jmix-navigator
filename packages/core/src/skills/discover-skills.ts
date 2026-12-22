import fs from 'node:fs';
import path from 'node:path';

import { loadCursorIgnoreRules } from '../context/cursorignore.js';
import { fallbackSkillDescription, parseSkillMarkdown } from './frontmatter.js';
import {
  isBinaryFile,
  isHiddenName,
  isIgnoredRelative,
  isSafeSkillSlug,
  listDirNames,
  readUtf8File,
  realpathIfExists,
  resolveConfinedRealPath,
  resolveWorkspaceRoot,
  skillRelativePosix,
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
  skillDirReal: string,
  workspaceReal: string,
  skillDirRel: string,
  rules: ReturnType<typeof loadCursorIgnoreRules>,
): string[] {
  const files: string[] = [];
  const visitedDirs = new Set<string>();

  const walk = (absDir: string): void => {
    if (visitedDirs.has(absDir)) {
      return;
    }
    visitedDirs.add(absDir);
    for (const name of listDirNames(absDir)) {
      if (isHiddenName(name)) {
        continue;
      }
      const childAbs = path.join(absDir, name);
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(childAbs);
      } catch {
        continue;
      }

      const real = resolveConfinedRealPath(childAbs, skillDirReal, workspaceReal);
      if (!real) {
        continue;
      }

      let realStat: fs.Stats;
      try {
        realStat = fs.statSync(real);
      } catch {
        continue;
      }

      if (stat.isSymbolicLink() && realStat.isDirectory()) {
        // Directory symlink: only walk when the target stays inside the skill folder.
        walk(real);
        continue;
      }

      if (realStat.isDirectory()) {
        walk(real);
        continue;
      }

      if (!realStat.isFile()) {
        continue;
      }

      const relToSkill = skillRelativePosix(skillDirReal, real);
      if (!relToSkill || relToSkill === 'SKILL.md') {
        continue;
      }

      const repoRel = `${skillDirRel}/${relToSkill}`;
      if (isIgnoredRelative(repoRel, rules)) {
        continue;
      }
      if (isBinaryFile(real)) {
        continue;
      }
      files.push(relToSkill);
    }
  };

  walk(skillDirReal);
  files.sort((a, b) => a.localeCompare(b));
  return files;
}

function readSkillEntry(
  workspaceReal: string,
  source: SkillSource,
  slug: string,
  rules: ReturnType<typeof loadCursorIgnoreRules>,
): SkillCatalogEntry | null {
  if (!isSafeSkillSlug(slug) || isHiddenName(slug)) {
    return null;
  }

  const skillDirAbs = path.join(workspaceReal, source, slug);
  const skillDirRel = toSafeWorkspaceRelative(skillDirAbs, workspaceReal);
  if (!skillDirRel) {
    return null;
  }
  if (isIgnoredRelative(skillDirRel, rules) || isIgnoredRelative(`${skillDirRel}/`, rules)) {
    return null;
  }

  const skillDirReal = realpathIfExists(skillDirAbs);
  if (!skillDirReal) {
    return null;
  }
  if (!resolveConfinedRealPath(skillDirAbs, workspaceReal, workspaceReal)) {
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
  if (!skillMdReal) {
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
  if (isIgnoredRelative(skillMdRel, rules)) {
    return null;
  }

  const raw = readUtf8File(skillMdReal);
  if (raw === null) {
    return null;
  }

  const parsed = parseSkillMarkdown(raw, slug);
  const files = listHelperFiles(skillDirReal, workspaceReal, skillDirRel, rules);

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
    if (!resolveConfinedRealPath(sourceAbs, workspaceReal, workspaceReal)) {
      continue;
    }
    const sourceRel = toSafeWorkspaceRelative(sourceAbs, workspaceReal);
    if (!sourceRel || isIgnoredRelative(sourceRel, rules)) {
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

    for (const slug of listDirNames(sourceReal)) {
      if (byId.has(slug)) {
        continue;
      }
      const entry = readSkillEntry(workspaceReal, source, slug, rules);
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
