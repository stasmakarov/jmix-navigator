import type { AddOnArtifactFact, AddOnFact, AddOnKind, Provenance } from '../model/index.js';
import { addOnNodeId } from '../model/index.js';

export interface RawGradleDependency {
  coordinate: string;
  configuration?: string;
  provenance: Provenance;
}

const GRADLE_DEP_CONFIGS =
  'implementation|api|runtimeOnly|compileOnly|testImplementation|testRuntimeOnly|annotationProcessor';
const DEP_GROOVY_RE = new RegExp(
  `(?:${GRADLE_DEP_CONFIGS})\\s*\\(?['"]([^'"]+)['"]\\)?`,
  'gm',
);
const DEP_KOTLIN_RE = new RegExp(
  `(?:${GRADLE_DEP_CONFIGS})\\s*\\(\\s*"([^"]+)"\\s*\\)`,
  'gm',
);

const FRAMEWORK_KEYS = new Set(['core', 'data', 'security', 'flowui']);

const DISPLAY_NAME_MAP: Record<string, string> = {
  appsettings: 'Application Settings',
  datatools: 'Data Tools',
  localfs: 'Local File Storage',
  flowui: 'Flow UI',
  bpm: 'BPM',
  email: 'Email Sending',
  data: 'Data',
  security: 'Security',
  core: 'Core',
  audit: 'Audit',
  notifications: 'Notifications',
  quartz: 'Quartz',
  reports: 'Reports',
  rest: 'REST',
  search: 'Search',
  oidc: 'OIDC',
  ldap: 'LDAP',
  multitenancy: 'Multitenancy',
  webdav: 'WebDAV',
  charts: 'Charts',
  maps: 'Maps',
  gridexport: 'Grid Export',
  pessimisticlock: 'Pessimistic Lock',
  messagetemplates: 'Message Templates',
  superset: 'Superset',
  dynattr: 'Dynamic Attributes',
  graphql: 'GraphQL',
  businesscalendar: 'Business Calendar',
  emailtemplates: 'Email Templates',
};

const EXCLUDED_GROUP_PREFIXES = [
  'org.springframework.',
  'org.springframework',
  'org.springdoc.',
  'org.hibernate.',
  'jakarta.',
  'javax.',
  'com.fasterxml.',
  'org.apache.',
  'org.slf4j.',
  'ch.qos.logback.',
];

function parseCoordinate(coord: string): { group: string; artifact: string } | null {
  const trimmed = coord.trim();
  const at = trimmed.lastIndexOf(':');
  if (at <= 0) {
    return null;
  }
  return {
    group: trimmed.slice(0, at),
    artifact: trimmed.slice(at + 1),
  };
}

function isExcludedLibrary(group: string, artifact: string): boolean {
  if (group === 'org.springframework.boot' && artifact.startsWith('spring-boot-starter')) {
    return true;
  }
  for (const prefix of EXCLUDED_GROUP_PREFIXES) {
    if (group.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

function isJmixAddOnCandidate(group: string, artifact: string): boolean {
  if (isExcludedLibrary(group, artifact)) {
    return false;
  }
  if (group.startsWith('io.jmix.')) {
    return true;
  }
  const hay = `${group}:${artifact}`.toLowerCase();
  if (hay.includes('jmix')) {
    return true;
  }
  if (
    artifact.endsWith('-starter') ||
    artifact.endsWith('-flowui-starter') ||
    artifact.endsWith('-rest-starter')
  ) {
    return true;
  }
  return false;
}

function stripStarterSuffix(artifact: string): string {
  return artifact
    .replace(/-(?:flowui|rest|data|kotlin)-starter$/, '')
    .replace(/-starter$/, '');
}

function stripJmixPrefix(name: string): string {
  return name.startsWith('jmix-') ? name.slice('jmix-'.length) : name;
}

function thirdPartyBaseKey(group: string, artifact: string): string {
  const base = stripStarterSuffix(stripJmixPrefix(artifact));
  return `${group}:${base}`;
}

function ioJmixLogicalKey(group: string): string | null {
  if (!group.startsWith('io.jmix.')) {
    return null;
  }
  const rest = group.slice('io.jmix.'.length);
  const seg = rest.split('.')[0];
  return seg || null;
}

function looksLikeVersionToken(token: string): boolean {
  return /^\d+(\.\d+){1,3}([.+_-][\w.-]*)?$/.test(token);
}

function extractVariant(logicalKey: string, artifact: string): string {
  let name = stripJmixPrefix(artifact);
  if (name.endsWith('-starter')) {
    name = name.slice(0, -'-starter'.length);
  }
  let variant: string;
  if (logicalKey && name === logicalKey) {
    variant = 'core';
  } else if (logicalKey && name.startsWith(`${logicalKey}-`)) {
    variant = name.slice(logicalKey.length + 1);
  } else if (!name) {
    variant = 'core';
  } else {
    variant = name;
  }
  return looksLikeVersionToken(variant) ? 'core' : variant;
}

function displayNameForKey(key: string, kind: AddOnKind): string {
  const mapped = DISPLAY_NAME_MAP[key.toLowerCase()];
  if (mapped) {
    return mapped;
  }
  if (kind === 'third-party' && key.includes(':')) {
    const base = key.split(':')[1] ?? key;
    return titleCase(base.replace(/-/g, ' '));
  }
  return titleCase(key.replace(/-/g, ' '));
}

function titleCase(s: string): string {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function variantSortKey(variant: string): string {
  if (variant === 'core') {
    return '\0';
  }
  return variant;
}

export function parseGradleDependencies(
  content: string,
  repoRelativeFile: string,
  provenanceAt: (file: string, text: string, index: number) => Provenance,
): RawGradleDependency[] {
  const deps: RawGradleDependency[] = [];
  const seen = new Set<string>();

  const scan = (re: RegExp): void => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const full = m[0];
      const coord = m[1]?.trim();
      if (!coord || !coord.includes(':')) {
        continue;
      }
      const configMatch = full.match(new RegExp(`^(${GRADLE_DEP_CONFIGS})`));
      const configuration = configMatch?.[1];
      const dedupe = `${configuration ?? ''}\0${coord}`;
      if (seen.has(dedupe)) {
        continue;
      }
      seen.add(dedupe);
      deps.push({
        coordinate: coord,
        configuration,
        provenance: provenanceAt(repoRelativeFile, content, m.index),
      });
    }
  };

  scan(DEP_GROOVY_RE);
  scan(DEP_KOTLIN_RE);
  return deps.sort((a, b) => a.coordinate.localeCompare(b.coordinate));
}

export function groupDependenciesIntoAddOns(raw: RawGradleDependency[]): AddOnFact[] {
  const byKey = new Map<
    string,
    { kind: AddOnKind; artifacts: AddOnArtifactFact[]; key: string }
  >();

  for (const dep of raw) {
    const parsed = parseCoordinate(dep.coordinate);
    if (!parsed) {
      continue;
    }
    const { group, artifact } = parsed;
    if (!isJmixAddOnCandidate(group, artifact)) {
      continue;
    }

    let key: string;
    let kind: AddOnKind;
    let variantKey: string;

    const jmixSeg = ioJmixLogicalKey(group);
    if (jmixSeg) {
      key = jmixSeg;
      kind = FRAMEWORK_KEYS.has(jmixSeg) ? 'framework' : 'addon';
      variantKey = jmixSeg;
    } else {
      key = thirdPartyBaseKey(group, artifact);
      kind = 'third-party';
      variantKey = key.split(':')[1] ?? key;
    }

    const variant = extractVariant(variantKey, artifact);
    const artifactFact: AddOnArtifactFact = {
      coordinate: dep.coordinate,
      variant,
      configuration: dep.configuration,
      provenance: dep.provenance,
    };

    let bucket = byKey.get(key);
    if (!bucket) {
      bucket = { kind, artifacts: [], key };
      byKey.set(key, bucket);
    }
    bucket.artifacts.push(artifactFact);
  }

  const addOns: AddOnFact[] = [];
  for (const bucket of byKey.values()) {
    bucket.artifacts.sort((a, b) => {
      const v = variantSortKey(a.variant).localeCompare(variantSortKey(b.variant));
      if (v !== 0) {
        return v;
      }
      return a.coordinate.localeCompare(b.coordinate);
    });
    const provenance = bucket.artifacts[0]?.provenance ?? {
      file: '',
      line: 1,
      confidence: 'derived' as const,
    };
    addOns.push({
      id: addOnNodeId(bucket.key),
      key: bucket.key,
      displayName: displayNameForKey(bucket.key, bucket.kind),
      kind: bucket.kind,
      artifacts: bucket.artifacts,
      provenance,
    });
  }

  return addOns.sort((a, b) => a.key.localeCompare(b.key));
}