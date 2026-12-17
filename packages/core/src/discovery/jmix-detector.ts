import path from 'node:path';

import type { JmixProjectInfo, Provenance } from '../model/index.js';
import { toRepoRelativePath } from './paths.js';
import { readTextFileOrNull } from './read-text.js';

const JMIX_PLUGIN_ID_RE = /\b(?:id|plugin)\s*(?:\(\s*)?['"]io\.jmix(?:\.gradle)?['"]/m;
const JMIX_PLUGIN_ALIAS_RE = /\b(?:alias\s*\(\s*)?libs\.plugins\.jmix\b/m;
const JMIX_DEP_RE = /\bio\.jmix[\w.-]*\b/m;

const PLUGIN_VERSION_GROOVY_RE =
  /(?:id|plugin)\s*(?:\(\s*)?['"]io\.jmix(?:\.gradle)?['"]\s*\)?\s*version\s+['"]([^'"]+)['"]/m;
const PLUGIN_VERSION_KOTLIN_RE =
  /(?:id|plugin)\s*\(\s*["']io\.jmix(?:\.gradle)?["']\s*\)\s*version\s+["']([^'"]+)["']/m;

const EXT_JMIX_VERSION_RE = /(?:^|\s)jmixVersion\s*=\s*['"]([^'"]+)['"]/m;
const GRADLE_PROPERTIES_JMIX_RE = /^jmixVersion\s*=\s*(.+)\s*$/m;

/** `[plugins] jmix = { id = "io.jmix", version = "3.0.2" }` and similar. */
const TOML_PLUGIN_BLOCK_RE =
  /jmix\s*=\s*\{[^}]*\bid\s*=\s*["']io\.jmix(?:\.gradle)?["'][^}]*\}/m;
const TOML_PLUGIN_INLINE_VERSION_RE = /\bversion\s*=\s*["']([^'"]+)["']/;
const TOML_PLUGIN_VERSION_REF_RE = /\bversion\.ref\s*=\s*["']([^'"]+)["']/;
const TOML_VERSIONS_JMIX_RE = /^jmix\s*=\s*["']([^'"]+)["']\s*$/m;

function lineNumberAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

function provenanceAt(
  repoRelativeFile: string,
  text: string,
  index: number,
  confidence: Provenance['confidence'],
): Provenance {
  return {
    file: repoRelativeFile,
    line: lineNumberAt(text, index),
    confidence,
  };
}

function firstMatch(
  text: string,
  re: RegExp,
): { match: RegExpMatchArray; index: number } | null {
  const match = text.match(re);
  if (!match || match.index === undefined) {
    return null;
  }
  return { match, index: match.index };
}

export function analyzeTextForJmix(
  content: string,
  repoRelativeFile: string,
): { isJmix: boolean; version?: string; provenance: Provenance[] } {
  const provenance: Provenance[] = [];
  let isJmix = false;
  let version: string | undefined;

  const pluginHit = firstMatch(content, JMIX_PLUGIN_ID_RE);
  if (pluginHit) {
    isJmix = true;
    provenance.push(
      provenanceAt(repoRelativeFile, content, pluginHit.index, 'explicit'),
    );
    const vGroovy = firstMatch(content, PLUGIN_VERSION_GROOVY_RE);
    const vKotlin = firstMatch(content, PLUGIN_VERSION_KOTLIN_RE);
    const verHit = vGroovy ?? vKotlin;
    if (verHit?.match[1]) {
      version = verHit.match[1].trim();
      provenance.push(
        provenanceAt(repoRelativeFile, content, verHit.index, 'explicit'),
      );
    }
  }

  const aliasHit = firstMatch(content, JMIX_PLUGIN_ALIAS_RE);
  if (aliasHit) {
    isJmix = true;
    provenance.push(
      provenanceAt(repoRelativeFile, content, aliasHit.index, 'explicit'),
    );
  }

  if (!isJmix && JMIX_DEP_RE.test(content)) {
    isJmix = true;
    const depHit = firstMatch(content, JMIX_DEP_RE);
    if (depHit) {
      provenance.push(
        provenanceAt(repoRelativeFile, content, depHit.index, 'explicit'),
      );
    }
  }

  const extHit = firstMatch(content, EXT_JMIX_VERSION_RE);
  if (extHit?.match[1] && !version) {
    version = extHit.match[1].trim();
    if (isJmix) {
      provenance.push(
        provenanceAt(repoRelativeFile, content, extHit.index, 'derived'),
      );
    }
  }

  const propsHit = firstMatch(content, GRADLE_PROPERTIES_JMIX_RE);
  if (propsHit?.match[1]) {
    const v = propsHit.match[1].trim();
    if (!version) {
      version = v;
    }
    if (isJmix) {
      provenance.push(
        provenanceAt(repoRelativeFile, content, propsHit.index, 'derived'),
      );
    }
  }

  const tomlPlugin = firstMatch(content, TOML_PLUGIN_BLOCK_RE);
  if (tomlPlugin) {
    isJmix = true;
    provenance.push(
      provenanceAt(repoRelativeFile, content, tomlPlugin.index, 'explicit'),
    );
    const block = tomlPlugin.match[0];
    if (!version) {
      const inline = block.match(TOML_PLUGIN_INLINE_VERSION_RE);
      if (inline?.[1]) {
        version = inline[1].trim();
      } else {
        const ref = block.match(TOML_PLUGIN_VERSION_REF_RE);
        if (ref?.[1]) {
          const refKey = ref[1];
          const refVerRe = new RegExp(
            `^${refKey}\\s*=\\s*["']([^'"]+)["']\\s*$`,
            'm',
          );
          const refHit = content.match(refVerRe);
          if (refHit?.[1]) {
            version = refHit[1].trim();
            provenance.push(
              provenanceAt(repoRelativeFile, content, tomlPlugin.index, 'derived'),
            );
          }
        }
      }
    }
  }

  const tomlVer = firstMatch(content, TOML_VERSIONS_JMIX_RE);
  if (tomlVer?.match[1] && !version) {
    version = tomlVer.match[1].trim();
    if (isJmix) {
      provenance.push(
        provenanceAt(repoRelativeFile, content, tomlVer.index, 'derived'),
      );
    }
  }

  return { isJmix, version, provenance };
}

export interface GradleFileRef {
  absolutePath: string;
  repoRelativePath: string;
}

/**
 * Collect Gradle-related files to inspect for Jmix (root + each module build file + catalog).
 */
export async function collectJmixCandidateFiles(
  workspaceRoot: string,
  buildFilePaths: string[],
): Promise<GradleFileRef[]> {
  const refs: GradleFileRef[] = [];
  const seen = new Set<string>();

  const add = (absolutePath: string) => {
    const repoRelativePath = toRepoRelativePath(absolutePath, workspaceRoot);
    if (seen.has(repoRelativePath)) {
      return;
    }
    seen.add(repoRelativePath);
    refs.push({ absolutePath, repoRelativePath });
  };

  for (const rel of buildFilePaths) {
    add(path.join(workspaceRoot, rel));
  }

  const catalogCandidates = [
    'gradle/libs.versions.toml',
    ...buildFilePaths.map((bf) => {
      const dir = path.dirname(bf);
      return dir === '.' ? 'gradle/libs.versions.toml' : path.join(dir, 'gradle/libs.versions.toml');
    }),
  ];
  for (const rel of catalogCandidates) {
    add(path.join(workspaceRoot, rel));
  }

  add(path.join(workspaceRoot, 'gradle.properties'));
  for (const rel of buildFilePaths) {
    const dir = path.dirname(rel);
    if (dir !== '.') {
      add(path.join(workspaceRoot, dir, 'gradle.properties'));
    }
  }

  return refs;
}

export async function detectJmixProject(
  workspaceRoot: string,
  buildFilePaths: string[],
): Promise<JmixProjectInfo> {
  const files = await collectJmixCandidateFiles(workspaceRoot, buildFilePaths);
  const allProvenance: Provenance[] = [];
  let isJmixProject = false;
  let jmixVersion: string | undefined;

  for (const file of files) {
    const content = await readTextFileOrNull(file.absolutePath);
    if (content === null) {
      continue;
    }
    const result = analyzeTextForJmix(content, file.repoRelativePath);
    if (result.isJmix) {
      isJmixProject = true;
      allProvenance.push(...result.provenance);
      if (result.version && !jmixVersion) {
        jmixVersion = result.version;
      }
    } else if (result.version && !jmixVersion) {
      // gradle.properties / catalog version without plugin in same file
      jmixVersion = result.version;
    }
  }

  return {
    isJmixProject,
    jmixVersion: isJmixProject ? jmixVersion : undefined,
    provenance: allProvenance,
  };
}