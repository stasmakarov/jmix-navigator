import type { ProvenanceConfidence } from '../model/index.js';

/** Workspace skill roots in deterministic precedence order (first wins on slug clash). */
export const SKILL_SOURCE_DIRS = [
  '.cursor/skills',
  '.claude/skills',
  '.agents/skills',
  'skills',
] as const;

export type SkillSource = (typeof SKILL_SOURCE_DIRS)[number];

export interface SkillProvenance {
  file: string;
  line: number;
  confidence: ProvenanceConfidence;
  extractor: 'skills/catalog';
}

export interface SkillCatalogEntry {
  id: string;
  name: string;
  description: string;
  /** Workspace-relative POSIX path to `SKILL.md`. */
  path: string;
  source: SkillSource;
  /** Helper/reference files relative to the skill directory (POSIX). */
  files: string[];
  tags?: string[];
  version?: string;
  alwaysApply?: boolean;
  provenance: SkillProvenance;
}

export interface LoadSkillOptions {
  /** Relative path inside the skill folder; default `SKILL.md`. */
  file?: string;
  maxChars?: number;
}

export interface LoadedSkill {
  id: string;
  name: string;
  description: string;
  /** Workspace-relative POSIX path to `SKILL.md`. */
  path: string;
  /** File loaded, relative to the skill folder (`SKILL.md` or a helper path). */
  file: string;
  content: string;
  truncated: boolean;
  availableFiles: string[];
  source: SkillSource;
  tags?: string[];
  version?: string;
  alwaysApply?: boolean;
  provenance: SkillProvenance;
}

export type LoadSkillErrorCode = 'NOT_FOUND' | 'INVALID_ARGUMENT';

export type LoadSkillResult =
  | { ok: true; skill: LoadedSkill }
  | { ok: false; code: LoadSkillErrorCode; message: string };

export interface ParsedSkillMarkdown {
  name?: string;
  description?: string;
  tags?: string[];
  version?: string;
  alwaysApply?: boolean;
  body: string;
  hadFrontmatter: boolean;
}
