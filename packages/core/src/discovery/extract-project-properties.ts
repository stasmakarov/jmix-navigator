import path from 'node:path';

import type {
  AddOnFact,
  EntityFact,
  GradleModuleInfo,
  JmixDependencyFact,
  ProjectPropertiesFact,
  ProjectPropertyValue,
  ProjectRepositoryFact,
  Provenance,
  ViewFact,
} from '../model/index.js';
import { groupDependenciesIntoAddOns, parseGradleDependencies, type RawGradleDependency } from './group-add-ons.js';
import { detectDominantIdPrefix } from './id-prefix.js';
import { toRepoRelativePath } from './paths.js';
import { readTextFileOrNull } from './read-text.js';

const ROOT_PROJECT_NAME_GROOVY_RE =
  /rootProject\.name\s*=\s*['"]([^'"]+)['"]/m;
const ROOT_PROJECT_NAME_KOTLIN_RE =
  /rootProject\.name\s*=\s*"([^"]+)"/m;

const JAVA_TOOLCHAIN_LANG_RE =
  /languageVersion\s*=\s*JavaLanguageVersion\.of\s*\(\s*(\d+)\s*\)/m;
const JVM_TOOLCHAIN_RE = /\bjvmToolchain\s*\(\s*(\d+)\s*\)/m;
const SOURCE_COMPAT_GROOVY_RE = /sourceCompatibility\s*=\s*['"]?(\d+)['"]?/m;
const SOURCE_COMPAT_KOTLIN_RE = /sourceCompatibility\s*=\s*JavaVersion\.VERSION_(\d+)_\w+/m;

const JMIX_LOCALES_PROPS_RE =
  /^jmix\.core\.available-locales\s*=\s*(.+)\s*$/m;
const JMIX_LOCALES_YAML_RE =
  /(?:^|\n)\s*jmix:\s*\n\s*core:\s*\n\s*available-locales:\s*([^\n#]+)/m;

const MESSAGES_BUNDLE_RE =
  /(?:^|\/)(messages(?:_([a-zA-Z][\w-]*))?)\.properties$/;

const MAVEN_CENTRAL_RE = /\bmavenCentral\s*\(/m;
const MAVEN_LOCAL_RE = /\bmavenLocal\s*\(/m;
const MAVEN_URL_GROOVY_RE =
  /\bmaven\s*\{[^}]*\burl\s+['"]([^'"]+)['"][^}]*\}/gms;
const MAVEN_URL_KOTLIN_RE =
  /\bmaven\s*\{[^}]*\burl\s*=\s*uri\s*\(\s*"([^"]+)"\s*\)[^}]*\}/gms;

const IO_JMIX_DEP_GROOVY_RE =
  /(?:implementation|api|runtimeOnly|compileOnly|testImplementation)\s*\(?['"](io\.jmix[^'"]+)['"]\)?/gm;
const IO_JMIX_DEP_KOTLIN_RE =
  /(?:implementation|api|runtimeOnly|compileOnly|testImplementation)\s*\(\s*"([^"]*io\.jmix[^"]*)"\s*\)/gm;

function lineNumberAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

function provenanceAt(
  repoRelativeFile: string,
  text: string,
  index: number,
  confidence: Provenance['confidence'] = 'explicit',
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

function repositoryLabelFromUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.host || url;
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0] ?? url;
  }
}

function stableRepoId(label: string, url?: string): string {
  const base = (url ?? label).replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  return `repo:${base}`;
}

function stableDepId(coordinate: string): string {
  return `jmix-dep:${coordinate.replace(/[^a-zA-Z0-9._-]+/g, '-')}`;
}

export function parseProjectNameFromSettings(
  content: string,
  repoRelativeFile: string,
): ProjectPropertyValue | undefined {
  const hit = firstMatch(content, ROOT_PROJECT_NAME_GROOVY_RE) ??
    firstMatch(content, ROOT_PROJECT_NAME_KOTLIN_RE);
  if (!hit?.match[1]) {
    return undefined;
  }
  return {
    value: hit.match[1].trim(),
    provenance: provenanceAt(repoRelativeFile, content, hit.index),
  };
}

export function parseJavaVersionFromBuild(
  content: string,
  repoRelativeFile: string,
): ProjectPropertyValue | undefined {
  const candidates = [
    JAVA_TOOLCHAIN_LANG_RE,
    JVM_TOOLCHAIN_RE,
    SOURCE_COMPAT_GROOVY_RE,
    SOURCE_COMPAT_KOTLIN_RE,
  ];
  for (const re of candidates) {
    const hit = firstMatch(content, re);
    if (hit?.match[1]) {
      return {
        value: hit.match[1].trim(),
        provenance: provenanceAt(repoRelativeFile, content, hit.index),
      };
    }
  }
  return undefined;
}

export function parseRepositoriesFromGradle(
  content: string,
  repoRelativeFile: string,
): ProjectRepositoryFact[] {
  const repos: ProjectRepositoryFact[] = [];
  const seen = new Set<string>();

  const push = (label: string, url: string | undefined, index: number): void => {
    const key = url ?? label;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    repos.push({
      id: stableRepoId(label, url),
      label,
      url,
      provenance: provenanceAt(repoRelativeFile, content, index),
    });
  };

  const central = firstMatch(content, MAVEN_CENTRAL_RE);
  if (central) {
    push('mavenCentral', undefined, central.index);
  }
  const local = firstMatch(content, MAVEN_LOCAL_RE);
  if (local) {
    push('mavenLocal', undefined, local.index);
  }

  for (const re of [MAVEN_URL_GROOVY_RE, MAVEN_URL_KOTLIN_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const url = m[1]?.trim();
      if (url) {
        push(repositoryLabelFromUrl(url), url, m.index);
      }
    }
  }

  return repos;
}

export function parseJmixDependenciesFromBuild(
  content: string,
  repoRelativeFile: string,
): JmixDependencyFact[] {
  const deps: JmixDependencyFact[] = [];
  const seen = new Set<string>();

  const scan = (re: RegExp): void => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const coord = m[1]?.trim();
      if (!coord || !coord.includes('io.jmix')) {
        continue;
      }
      if (seen.has(coord)) {
        continue;
      }
      seen.add(coord);
      deps.push({
        id: stableDepId(coord),
        coordinate: coord,
        provenance: provenanceAt(repoRelativeFile, content, m.index),
      });
    }
  };

  scan(IO_JMIX_DEP_GROOVY_RE);
  scan(IO_JMIX_DEP_KOTLIN_RE);
  return deps.sort((a, b) => a.coordinate.localeCompare(b.coordinate));
}

export function parseLocalesFromApplicationConfig(
  content: string,
  repoRelativeFile: string,
): ProjectPropertyValue[] {
  const hit =
    firstMatch(content, JMIX_LOCALES_PROPS_RE) ?? firstMatch(content, JMIX_LOCALES_YAML_RE);
  if (!hit?.match[1]) {
    return [];
  }
  const raw = hit.match[1].trim();
  const prov = provenanceAt(repoRelativeFile, content, hit.index);
  return raw
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((value) => ({ value, provenance: prov }));
}

export function localesFromMessageBundles(bundlePaths: string[]): ProjectPropertyValue[] {
  const locales = new Set<string>();
  for (const p of bundlePaths) {
    const m = p.match(MESSAGES_BUNDLE_RE);
    if (!m) {
      continue;
    }
    const loc = m[2];
    if (loc) {
      locales.add(loc);
    }
  }
  return [...locales].sort().map((value) => ({ value }));
}

function mergeLocales(
  fromConfig: ProjectPropertyValue[],
  fromBundles: ProjectPropertyValue[],
): ProjectPropertyValue[] {
  const byValue = new Map<string, ProjectPropertyValue>();
  for (const l of fromBundles) {
    byValue.set(l.value, l);
  }
  for (const l of fromConfig) {
    byValue.set(l.value, l);
  }
  return [...byValue.values()].sort((a, b) => a.value.localeCompare(b.value));
}

function mergeRepositories(existing: ProjectRepositoryFact[], next: ProjectRepositoryFact[]): ProjectRepositoryFact[] {
  const byKey = new Map<string, ProjectRepositoryFact>();
  for (const r of [...existing, ...next]) {
    const key = r.url ?? r.label;
    if (!byKey.has(key)) {
      byKey.set(key, r);
    }
  }
  return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function mergeJmixDeps(existing: JmixDependencyFact[], next: JmixDependencyFact[]): JmixDependencyFact[] {
  const byCoord = new Map<string, JmixDependencyFact>();
  for (const d of [...existing, ...next]) {
    if (!byCoord.has(d.coordinate)) {
      byCoord.set(d.coordinate, d);
    }
  }
  return [...byCoord.values()].sort((a, b) => a.coordinate.localeCompare(b.coordinate));
}

async function findApplicationConfigFiles(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<{ absolutePath: string; repoRelativePath: string }[]> {
  const names = [
    'application.properties',
    'application.yml',
    'application.yaml',
  ];
  const relDirs = new Set<string>();
  relDirs.add('src/main/resources');
  for (const mod of modules) {
    relDirs.add(path.posix.join(mod.directory, 'src/main/resources'));
  }

  const out: { absolutePath: string; repoRelativePath: string }[] = [];
  for (const dir of relDirs) {
    for (const name of names) {
      const abs = path.join(workspaceRoot, dir, name);
      const rel = toRepoRelativePath(abs, workspaceRoot);
      const text = await readTextFileOrNull(abs);
      if (text !== null) {
        out.push({ absolutePath: abs, repoRelativePath: rel });
      }
    }
  }
  return out;
}

export async function extractProjectProperties(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
  buildFilePaths: string[],
  entities: EntityFact[],
  views: ViewFact[],
): Promise<ProjectPropertiesFact> {
  const root = path.resolve(workspaceRoot);
  const basename = path.basename(root);

  let projectName: ProjectPropertyValue = { value: basename };
  let javaVersion: ProjectPropertyValue | undefined;
  let repositories: ProjectRepositoryFact[] = [];
  let jmixDependencies: JmixDependencyFact[] = [];
  let rawDependencies: RawGradleDependency[] = [];
  let locales: ProjectPropertyValue[] = [];

  const settingsCandidates = ['settings.gradle.kts', 'settings.gradle'];
  for (const name of settingsCandidates) {
    const abs = path.join(root, name);
    const content = await readTextFileOrNull(abs);
    if (content === null) {
      continue;
    }
    const rel = toRepoRelativePath(abs, root);
    const parsed = parseProjectNameFromSettings(content, rel);
    if (parsed) {
      projectName = parsed;
    }
    repositories = mergeRepositories(
      repositories,
      parseRepositoriesFromGradle(content, rel),
    );
    break;
  }

  const buildFiles = new Set<string>(buildFilePaths);
  for (const mod of modules) {
    if (mod.buildFile) {
      buildFiles.add(mod.buildFile);
    }
  }

  for (const rel of buildFiles) {
    const abs = path.join(root, rel);
    const content = await readTextFileOrNull(abs);
    if (content === null) {
      continue;
    }
    if (!javaVersion) {
      javaVersion = parseJavaVersionFromBuild(content, rel);
    }
    repositories = mergeRepositories(repositories, parseRepositoriesFromGradle(content, rel));
    jmixDependencies = mergeJmixDeps(
      jmixDependencies,
      parseJmixDependenciesFromBuild(content, rel),
    );
    rawDependencies = mergeRawDeps(
      rawDependencies,
      parseGradleDependencies(content, rel, (file, text, index) =>
        provenanceAt(file, text, index),
      ),
    );
  }

  const addOns: AddOnFact[] = groupDependenciesIntoAddOns(rawDependencies);

  const configLocales: ProjectPropertyValue[] = [];
  const configFiles = await findApplicationConfigFiles(root, modules);
  for (const file of configFiles) {
    const content = await readTextFileOrNull(file.absolutePath);
    if (content === null) {
      continue;
    }
    configLocales.push(
      ...parseLocalesFromApplicationConfig(content, file.repoRelativePath),
    );
  }

  const bundlePaths: string[] = [];
  for (const mod of modules) {
    bundlePaths.push(...mod.discoveredFiles.messageBundles);
  }
  locales = mergeLocales(configLocales, localesFromMessageBundles(bundlePaths));

  const entityViewPrefix = detectDominantIdPrefix([
    ...entities.map((e) => e.entityName),
    ...views.map((v) => v.viewId),
  ]);

  return {
    projectName,
    javaVersion,
    locales,
    repositories,
    jmixDependencies,
    addOns,
    entityViewPrefix,
  };
}

function mergeRawDeps(
  existing: RawGradleDependency[],
  next: RawGradleDependency[],
): RawGradleDependency[] {
  const byKey = new Map<string, RawGradleDependency>();
  for (const d of [...existing, ...next]) {
    const key = `${d.configuration ?? ''}\0${d.coordinate}`;
    if (!byKey.has(key)) {
      byKey.set(key, d);
    }
  }
  return [...byKey.values()].sort((a, b) => a.coordinate.localeCompare(b.coordinate));
}