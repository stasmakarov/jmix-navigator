import path from 'node:path';

import {
  isPathIgnored,
  loadCursorIgnoreRules,
  type CursorIgnoreRules,
} from '../context/cursorignore.js';
import { maskSecretsInString } from '../context/secret-masking.js';
import type { Provenance } from '../model/provenance.js';
import type { ProjectScanResult } from '../model/index.js';

function mapProvenance(p: Provenance): { file: string; line: number; confidence: string } {
  return {
    file: maskSecretsInString(p.file),
    line: p.line,
    confidence: p.confidence,
  };
}

export interface MapLocaleEntry {
  value: string;
  provenance?: { file: string; line: number; confidence: string };
}

export interface MapGradleModule {
  name: string;
  /** Omitted when Gradle reports the composite root path `:` only. */
  projectPath?: string;
  /** Repo-relative module directory; omitted when empty. */
  directory?: string;
}

export interface MapCounts {
  entities: number;
  views: number;
  roles: number;
  enums: number;
  liquibaseChangesets: number;
  messageEntries: number;
  menuItems: number;
}

export interface MapData {
  projectName: string;
  jmix: {
    detected: boolean;
    version: string | null;
    provenance: Array<{ file: string; line: number; confidence: string }>;
  };
  javaVersion: { value: string; provenance?: { file: string; line: number; confidence: string } } | null;
  locales: MapLocaleEntry[];
  gradleModules: MapGradleModule[];
  entityViewPrefix: string | null;
  counts: MapCounts;
  refreshCommands: string[];
}

export function buildMapData(scan: ProjectScanResult, workspaceRoot?: string): MapData {
  const ignoreRules = workspaceRoot ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  const props = scan.projectProperties;
  const projectName =
    props?.projectName.value ?? path.basename(scan.workspaceRoot);

  const javaVersion = props?.javaVersion
  ? {
      value: maskSecretsInString(props.javaVersion.value),
      provenance:
        props.javaVersion.provenance &&
        provenanceAllowed(props.javaVersion.provenance.file, ignoreRules)
          ? mapProvenance(props.javaVersion.provenance)
          : undefined,
    }
  : null;

  const locales: MapLocaleEntry[] = (props?.locales ?? [])
    .filter(
      (l) =>
        !l.provenance || provenanceAllowed(l.provenance.file, ignoreRules),
    )
    .map((l) => ({
      value: maskSecretsInString(l.value),
      provenance: l.provenance ? mapProvenance(l.provenance) : undefined,
    }));

  return {
    projectName: maskSecretsInString(projectName),
    jmix: {
      detected: scan.jmix.isJmixProject,
      version: scan.jmix.jmixVersion ? maskSecretsInString(scan.jmix.jmixVersion) : null,
      provenance: scan.jmix.provenance
        .filter((p) => provenanceAllowed(p.file, ignoreRules))
        .map(mapProvenance),
    },
    javaVersion,
    locales,
    gradleModules: scan.modules.map((mod) => mapGradleModule(mod)),
    entityViewPrefix: props?.entityViewPrefix ?? null,
    counts: {
      entities: scan.entities.length,
      views: scan.views.length,
      roles: scan.roles.length,
      enums: scan.enums.length,
      liquibaseChangesets: scan.liquibaseChangesets.length,
      messageEntries: scan.messageEntries.length,
      menuItems: scan.menuItems.length,
    },
    refreshCommands: [
      'jmix-navigator summary --json',
      'jmix-navigator find <query>',
      'jmix-navigator context entity <target>',
    ],
  };
}

function mapGradleModule(mod: {
  name: string;
  projectPath: string;
  directory: string;
}): MapGradleModule {
  const row: MapGradleModule = { name: mod.name };
  if (mod.projectPath && mod.projectPath !== ':') {
    row.projectPath = mod.projectPath;
  }
  if (mod.directory) {
    row.directory = mod.directory;
  }
  return row;
}

function provenanceAllowed(file: string | undefined, rules: CursorIgnoreRules | undefined): boolean {
  if (!file || !rules) {
    return true;
  }
  return !isPathIgnored(file, rules);
}