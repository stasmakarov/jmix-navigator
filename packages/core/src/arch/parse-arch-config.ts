import fs from 'node:fs';
import path from 'node:path';

import yaml from 'js-yaml';

import { loadCursorIgnoreRules } from '../context/cursorignore.js';
import { toRepoRelativePath } from '../discovery/paths.js';
import { normalizeBuildDir } from '../modules/module-paths.js';
import type { ModuleMapResult } from '../modules/types.js';
import { packageGlobsMayOverlap, isValidJavaPackageGlob } from './package-glob.js';
import {
  isRealPathInsideWorkspace,
  validateDocsPath,
  validateWorkspaceRelativePosixPath,
} from './path-validation.js';
import type {
  ArchConfig,
  ArchConfigDiagnostic,
  ArchContextEntry,
  ArchModuleEntry,
  ArchModuleLayer,
  ArchRulesConfig,
  ContextConfigPrecedenceResult,
  LegacyFeatureGroups,
  ParsedArchConfig,
} from './types.js';
import { ARCH_CONFIG_SCHEMA_VERSION } from './types.js';
import { lineForYamlKey, lineForYamlScalar } from './yaml-lines.js';

export const ARCH_CONFIG_FILE_NAME = 'jmix-navigator.yml';

const ALLOWED_MODULE_LAYERS = new Set<ArchModuleLayer>([
  'core',
  'flowui',
  'integration',
  'starter',
  'app',
  'unknown',
]);

const FORBIDDEN_SCALAR_HOOKS_RE = /\$\{|\bhttps?:\/\//i;

function diagnostic(
  partial: Omit<ArchConfigDiagnostic, 'file'> & { file?: string },
  configPath: string,
): ArchConfigDiagnostic {
  return {
    file: partial.file ?? configPath,
    code: partial.code,
    message: partial.message,
    line: partial.line,
    path: partial.path,
  };
}

function detectForbiddenYamlFeatures(sourceText: string, configPath: string): ArchConfigDiagnostic[] {
  const out: ArchConfigDiagnostic[] = [];
  const lines = sourceText.split(/\r\n|\n|\r/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (trimmed.startsWith('!') || /\s!include\b/i.test(line) || /<<:\s*\*/.test(line)) {
      out.push(
        diagnostic(
          {
            code: 'forbidden-yaml-feature',
            message: 'YAML tags, merges, and includes are not allowed in jmix-navigator.yml',
            line: i + 1,
          },
          configPath,
        ),
      );
    }
    if (FORBIDDEN_SCALAR_HOOKS_RE.test(line)) {
      out.push(
        diagnostic(
          {
            code: 'forbidden-yaml-feature',
            message: 'Expressions and network URLs are not allowed in jmix-navigator.yml',
            line: i + 1,
          },
          configPath,
        ),
      );
    }
  }
  return out;
}

function asStringRecord(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string') {
      out.push(item);
    } else {
      return undefined;
    }
  }
  return out;
}

function buildRootIndex(moduleMap?: ModuleMapResult): Map<string, string[]> {
  const index = new Map<string, string[]>();
  if (!moduleMap) {
    return index;
  }
  for (const mod of moduleMap.modules) {
    const key = normalizeBuildDir(mod.directory);
    const list = index.get(key) ?? [];
    list.push(mod.id);
    index.set(key, list);
  }
  return index;
}

function resolveRootToGradleModule(
  root: string,
  rootIndex: Map<string, string[]>,
): { state: 'ok' | 'unknown' | 'ambiguous'; gradleModuleIds?: string[] } {
  const validated = validateWorkspaceRelativePosixPath(root);
  if (!validated.ok || !validated.normalized) {
    return { state: 'unknown' };
  }
  const matches = rootIndex.get(validated.normalized) ?? [];
  if (matches.length === 0) {
    return { state: 'unknown' };
  }
  if (matches.length > 1) {
    return { state: 'ambiguous', gradleModuleIds: matches };
  }
  return { state: 'ok', gradleModuleIds: matches };
}

export interface ParseArchConfigOptions {
  workspaceRoot?: string;
  moduleMap?: ModuleMapResult;
  configPath?: string;
  respectCursorIgnore?: boolean;
}

export function parseArchConfigYaml(
  sourceText: string,
  options: ParseArchConfigOptions = {},
): ParsedArchConfig {
  const configPath =
    options.configPath ??
    (options.workspaceRoot
      ? toRepoRelativePath(path.join(path.resolve(options.workspaceRoot), ARCH_CONFIG_FILE_NAME), path.resolve(options.workspaceRoot))
      : ARCH_CONFIG_FILE_NAME);

  const diagnostics: ArchConfigDiagnostic[] = [
    ...detectForbiddenYamlFeatures(sourceText, configPath),
  ];

  let document: unknown;
  try {
    document = yaml.load(sourceText, {
      schema: yaml.DEFAULT_SCHEMA,
      json: true,
    });
  } catch (err) {
    diagnostics.push(
      diagnostic(
        {
          code: 'invalid-field-type',
          message: `YAML parse error: ${err instanceof Error ? err.message : String(err)}`,
          line: 1,
        },
        configPath,
      ),
    );
    return { diagnostics, configPath, sourceText };
  }

  const record = asStringRecord(document);
  if (!record) {
    diagnostics.push(
      diagnostic(
        {
          code: 'invalid-field-type',
          message: 'jmix-navigator.yml root must be a mapping',
          line: 1,
        },
        configPath,
      ),
    );
    return { diagnostics, configPath, sourceText };
  }

  const schemaVersion = record.schemaVersion;
  if (schemaVersion !== ARCH_CONFIG_SCHEMA_VERSION) {
    diagnostics.push(
      diagnostic(
        {
          code: 'invalid-schema-version',
          message: `schemaVersion must be ${ARCH_CONFIG_SCHEMA_VERSION}`,
          line: lineForYamlKey(sourceText, 'schemaVersion'),
          path: 'schemaVersion',
        },
        configPath,
      ),
    );
    return { diagnostics, configPath, sourceText };
  }

  const preset = typeof record.preset === 'string' ? record.preset.trim() : undefined;

  const modulesRecord = asStringRecord(record.modules);
  if (!modulesRecord) {
    diagnostics.push(
      diagnostic(
        {
          code: 'missing-required-field',
          message: 'modules mapping is required',
          line: lineForYamlKey(sourceText, 'modules'),
          path: 'modules',
        },
        configPath,
      ),
    );
    return { diagnostics, configPath, sourceText };
  }

  const contextsRecord = asStringRecord(record.contexts) ?? {};
  const rulesRecord = asStringRecord(record.rules) ?? {};

  const rootIndex = buildRootIndex(options.moduleMap);
  const cursorIgnore =
    options.respectCursorIgnore !== false && options.workspaceRoot
      ? loadCursorIgnoreRules(path.resolve(options.workspaceRoot))
      : undefined;

  const modules: Record<string, ArchModuleEntry> = {};
  const archRootToModuleIds = new Map<string, string[]>();

  for (const [moduleId, rawEntry] of Object.entries(modulesRecord)) {
    const entry = asStringRecord(rawEntry);
    const line = lineForYamlKey(sourceText, moduleId);
    if (!entry) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: `modules.${moduleId} must be a mapping`,
            line,
            path: `modules.${moduleId}`,
          },
          configPath,
        ),
      );
      continue;
    }

    const root = typeof entry.root === 'string' ? entry.root.trim() : '';
    if (!root) {
      diagnostics.push(
        diagnostic(
          {
            code: 'missing-required-field',
            message: `modules.${moduleId}.root is required`,
            line,
            path: `modules.${moduleId}.root`,
          },
          configPath,
        ),
      );
      continue;
    }

    const rootValidation = validateWorkspaceRelativePosixPath(root);
    if (!rootValidation.ok) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-module-root',
            message: `modules.${moduleId}.root: ${rootValidation.reason}`,
            line: lineForYamlScalar(sourceText, root, moduleId) ?? line,
            path: `modules.${moduleId}.root`,
          },
          configPath,
        ),
      );
      continue;
    }

    if (options.moduleMap) {
      const resolved = resolveRootToGradleModule(root, rootIndex);
      if (resolved.state === 'unknown') {
        diagnostics.push(
          diagnostic(
            {
              code: 'unknown-module-root',
              message: `modules.${moduleId}.root does not match any discovered Gradle project directory`,
              line: lineForYamlScalar(sourceText, root, moduleId) ?? line,
              path: `modules.${moduleId}.root`,
            },
            configPath,
          ),
        );
      } else if (resolved.state === 'ambiguous') {
        diagnostics.push(
          diagnostic(
            {
              code: 'ambiguous-module-root',
              message: `modules.${moduleId}.root matches multiple Gradle projects: ${resolved.gradleModuleIds?.join(', ')}`,
              line: lineForYamlScalar(sourceText, root, moduleId) ?? line,
              path: `modules.${moduleId}.root`,
            },
            configPath,
          ),
        );
      }
    }

    const layerRaw = typeof entry.layer === 'string' ? entry.layer.trim() : '';
    if (!layerRaw || !ALLOWED_MODULE_LAYERS.has(layerRaw as ArchModuleLayer)) {
      diagnostics.push(
        diagnostic(
          {
            code: 'missing-required-field',
            message: `modules.${moduleId}.layer must be one of: ${[...ALLOWED_MODULE_LAYERS].join(', ')}`,
            line,
            path: `modules.${moduleId}.layer`,
          },
          configPath,
        ),
      );
      continue;
    }

    const archModule: ArchModuleEntry = {
      root: rootValidation.normalized!,
      layer: layerRaw as ArchModuleLayer,
    };
    if (typeof entry.buildId === 'string' && entry.buildId.trim()) {
      archModule.buildId = entry.buildId.trim();
    }
    if (typeof entry.projectId === 'string' && entry.projectId.trim()) {
      archModule.projectId = entry.projectId.trim();
    }
    modules[moduleId] = archModule;
    const normRoot = archModule.root;
    const owners = archRootToModuleIds.get(normRoot) ?? [];
    owners.push(moduleId);
    archRootToModuleIds.set(normRoot, owners);
  }

  for (const [normRoot, ids] of archRootToModuleIds) {
    if (ids.length <= 1) {
      continue;
    }
    for (const moduleId of ids) {
      diagnostics.push(
        diagnostic(
          {
            code: 'duplicate-module-root',
            message: `modules.${moduleId}.root duplicates another module entry (${normRoot}: ${ids.join(', ')})`,
            line: lineForYamlKey(sourceText, moduleId),
            path: `modules.${moduleId}.root`,
          },
          configPath,
        ),
      );
    }
  }

  const contexts: Record<string, ArchContextEntry> = {};
  for (const [contextId, rawEntry] of Object.entries(contextsRecord)) {
    const entry = asStringRecord(rawEntry);
    const line = lineForYamlKey(sourceText, contextId);
    if (!entry) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: `contexts.${contextId} must be a mapping`,
            line,
            path: `contexts.${contextId}`,
          },
          configPath,
        ),
      );
      continue;
    }

    const context: ArchContextEntry = {};
    const modulesList = asStringArray(entry.modules);
    if (entry.modules !== undefined && modulesList === undefined) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: `contexts.${contextId}.modules must be a string array`,
            line,
            path: `contexts.${contextId}.modules`,
          },
          configPath,
        ),
      );
    } else if (modulesList) {
      for (const archMod of modulesList) {
        if (!modules[archMod]) {
          diagnostics.push(
            diagnostic(
              {
                code: 'unknown-arch-module',
                message: `contexts.${contextId}.modules references unknown module id ${archMod}`,
                line: lineForYamlScalar(sourceText, archMod, contextId),
                path: `contexts.${contextId}.modules`,
              },
              configPath,
            ),
          );
        }
      }
      context.modules = modulesList;
    }

    const packagesList = asStringArray(entry.packages);
    if (entry.packages !== undefined && packagesList === undefined) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: `contexts.${contextId}.packages must be a string array`,
            line,
            path: `contexts.${contextId}.packages`,
          },
          configPath,
        ),
      );
    } else if (packagesList) {
      for (const glob of packagesList) {
        if (!isValidJavaPackageGlob(glob)) {
          diagnostics.push(
            diagnostic(
              {
                code: 'invalid-package-glob',
                message: `contexts.${contextId}.packages entry is not a valid Java package glob: ${glob}`,
                line: lineForYamlScalar(sourceText, glob, contextId),
                path: `contexts.${contextId}.packages`,
              },
              configPath,
            ),
          );
        }
      }
      context.packages = packagesList;
    }

    const docsList = asStringArray(entry.docs);
    if (entry.docs !== undefined && docsList === undefined) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: `contexts.${contextId}.docs must be a string array`,
            line,
            path: `contexts.${contextId}.docs`,
          },
          configPath,
        ),
      );
    } else if (docsList) {
      const validDocs: string[] = [];
      for (const docPath of docsList) {
        const validated = validateDocsPath(docPath, cursorIgnore);
        if (!validated.ok) {
          const code = validated.reason?.includes('cursorignore')
            ? 'cursorignore-docs-path'
            : 'invalid-docs-path';
          diagnostics.push(
            diagnostic(
              {
                code,
                message: `contexts.${contextId}.docs: ${validated.reason}`,
                line: lineForYamlScalar(sourceText, docPath, contextId),
                path: `contexts.${contextId}.docs`,
              },
              configPath,
            ),
          );
        } else {
          validDocs.push(validated.normalized!);
        }
      }
      context.docs = validDocs;
    }

    const publicServices = asStringArray(entry.publicServices);
    if (entry.publicServices !== undefined && publicServices === undefined) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: `contexts.${contextId}.publicServices must be a string array`,
            line,
            path: `contexts.${contextId}.publicServices`,
          },
          configPath,
        ),
      );
    } else if (publicServices) {
      context.publicServices = publicServices;
    }

    contexts[contextId] = context;
  }

  const contextIds = Object.keys(contexts);
  for (let i = 0; i < contextIds.length; i++) {
    for (let j = i + 1; j < contextIds.length; j++) {
      const aId = contextIds[i]!;
      const bId = contextIds[j]!;
      const ctxA = contexts[aId]!;
      const ctxB = contexts[bId]!;
      if (!contextModuleScopesOverlap(ctxA, ctxB)) {
        continue;
      }
      const aPkgs = ctxA.packages ?? [];
      const bPkgs = ctxB.packages ?? [];
      for (const pa of aPkgs) {
        for (const pb of bPkgs) {
          if (packageGlobsMayOverlap(pa, pb)) {
            diagnostics.push(
              diagnostic(
                {
                  code: 'context-package-overlap',
                  message: `contexts.${aId} and contexts.${bId} have overlapping package globs (${pa} ∩ ${pb})`,
                  path: `contexts.${aId}.packages`,
                },
                configPath,
              ),
            );
          }
        }
      }
    }
  }

  const rules: ArchRulesConfig = {};
  if (rulesRecord.forbiddenDependencies !== undefined) {
    const list = rulesRecord.forbiddenDependencies;
    if (!Array.isArray(list)) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: 'rules.forbiddenDependencies must be an array',
            line: lineForYamlKey(sourceText, 'forbiddenDependencies'),
            path: 'rules.forbiddenDependencies',
          },
          configPath,
        ),
      );
    } else {
      const forbidden: ArchRulesConfig['forbiddenDependencies'] = [];
      for (const item of list) {
        const map = asStringRecord(item);
        if (!map || typeof map.from !== 'string' || typeof map.to !== 'string') {
          diagnostics.push(
            diagnostic(
              {
                code: 'invalid-forbidden-dependency',
                message: 'rules.forbiddenDependencies entries require from and to module ids',
                path: 'rules.forbiddenDependencies',
              },
              configPath,
            ),
          );
          continue;
        }
        const from = map.from.trim();
        const to = map.to.trim();
        if (!from || !to) {
          diagnostics.push(
            diagnostic(
              {
                code: 'invalid-forbidden-dependency',
                message: 'rules.forbiddenDependencies from/to must be non-empty',
                path: 'rules.forbiddenDependencies',
              },
              configPath,
            ),
          );
          continue;
        }
        if (!modules[from] || !modules[to]) {
          diagnostics.push(
            diagnostic(
              {
                code: 'unknown-arch-module',
                message: `rules.forbiddenDependencies references unknown module (${from} → ${to})`,
                path: 'rules.forbiddenDependencies',
              },
              configPath,
            ),
          );
        }
        const severity =
          typeof map.severity === 'string' && ['error', 'warning', 'info'].includes(map.severity)
            ? (map.severity as 'error' | 'warning' | 'info')
            : undefined;
        forbidden.push({ from, to, severity });
      }
      if (forbidden.length) {
        rules.forbiddenDependencies = forbidden;
      }
    }
  }

  if (typeof rulesRecord.contextAccess === 'string') {
    rules.contextAccess = rulesRecord.contextAccess.trim();
  }

  const enabledRules = asStringArray(rulesRecord.enabledRules);
  if (rulesRecord.enabledRules !== undefined && enabledRules === undefined) {
    diagnostics.push(
      diagnostic(
        {
          code: 'invalid-field-type',
          message: 'rules.enabledRules must be a string array',
          path: 'rules.enabledRules',
        },
        configPath,
      ),
    );
  } else if (enabledRules) {
    rules.enabledRules = enabledRules;
  }

  if (rulesRecord.suppressions !== undefined) {
    const list = rulesRecord.suppressions;
    if (!Array.isArray(list)) {
      diagnostics.push(
        diagnostic(
          {
            code: 'invalid-field-type',
            message: 'rules.suppressions must be an array',
            path: 'rules.suppressions',
          },
          configPath,
        ),
      );
    } else {
      const suppressions: ArchRulesConfig['suppressions'] = [];
      for (const item of list) {
        const map = asStringRecord(item);
        const rule = typeof map?.rule === 'string' ? map.rule.trim() : '';
        const scope = typeof map?.scope === 'string' ? map.scope.trim() : '';
        const reason = typeof map?.reason === 'string' ? map.reason.trim() : '';
        if (!rule || !scope || !reason) {
          diagnostics.push(
            diagnostic(
              {
                code: 'invalid-suppression',
                message: 'rules.suppressions entries require rule, scope, and non-empty reason',
                path: 'rules.suppressions',
              },
              configPath,
            ),
          );
          continue;
        }
        suppressions.push({ rule, scope, reason });
      }
      if (suppressions.length) {
        rules.suppressions = suppressions;
      }
    }
  }

  const blocking = new Set<ArchConfigDiagnostic['code']>([
    'invalid-schema-version',
    'missing-required-field',
    'forbidden-yaml-feature',
  ]);

  const hasBlocking = diagnostics.some((d) => blocking.has(d.code));
  if (hasBlocking) {
    return { diagnostics, configPath, sourceText };
  }

  const config: ArchConfig = {
    schemaVersion: ARCH_CONFIG_SCHEMA_VERSION,
    preset,
    modules,
    contexts,
    rules,
  };

  return { config, diagnostics, configPath, sourceText };
}

function contextModuleScopesOverlap(a: ArchContextEntry, b: ArchContextEntry): boolean {
  const aMods = a.modules;
  const bMods = b.modules;
  const aScoped = Boolean(aMods?.length);
  const bScoped = Boolean(bMods?.length);
  if (aScoped && bScoped) {
    const setB = new Set(bMods);
    return aMods!.some((m) => setB.has(m));
  }
  return true;
}

export function readArchConfigFromWorkspace(
  workspaceRoot: string,
  options: Omit<ParseArchConfigOptions, 'workspaceRoot'> = {},
): ParsedArchConfig {
  const root = path.resolve(workspaceRoot);
  const abs = path.join(root, ARCH_CONFIG_FILE_NAME);
  if (!fs.existsSync(abs)) {
    return {
      diagnostics: [
        diagnostic(
          {
            code: 'missing-required-field',
            message: `${ARCH_CONFIG_FILE_NAME} was not found in the workspace root`,
          },
          ARCH_CONFIG_FILE_NAME,
        ),
      ],
      configPath: ARCH_CONFIG_FILE_NAME,
    };
  }
  if (!isRealPathInsideWorkspace(abs, root)) {
    return {
      diagnostics: [
        diagnostic(
          {
            code: 'config-outside-workspace',
            message: `${ARCH_CONFIG_FILE_NAME} must resolve inside the workspace root (symlinks escaping the workspace are rejected)`,
          },
          ARCH_CONFIG_FILE_NAME,
        ),
      ],
      configPath: ARCH_CONFIG_FILE_NAME,
    };
  }
  let sourceText: string;
  try {
    sourceText = fs.readFileSync(abs, 'utf8');
  } catch {
    return {
      diagnostics: [
        diagnostic(
          {
            code: 'missing-required-field',
            message: `${ARCH_CONFIG_FILE_NAME} was not found in the workspace root`,
          },
          ARCH_CONFIG_FILE_NAME,
        ),
      ],
      configPath: ARCH_CONFIG_FILE_NAME,
    };
  }
  const configPath = toRepoRelativePath(abs, root);
  return parseArchConfigYaml(sourceText, {
    ...options,
    workspaceRoot: root,
    configPath,
  });
}

function flattenLegacyGroups(groups: LegacyFeatureGroups): { name: string; prefixes: string[] }[] {
  const out: { name: string; prefixes: string[] }[] = [];
  for (const [key, value] of Object.entries(groups)) {
    if (Array.isArray(value)) {
      out.push({ name: key, prefixes: value });
    } else if (value && typeof value === 'object') {
      for (const [modId, prefixes] of Object.entries(value)) {
        if (Array.isArray(prefixes)) {
          out.push({ name: `${key}@${modId}`, prefixes });
        }
      }
    }
  }
  return out;
}

export function resolveContextConfigPrecedence(
  archParse: ParsedArchConfig,
  legacyFeatureGroups: LegacyFeatureGroups | undefined,
  configPath = archParse.configPath,
): ContextConfigPrecedenceResult {
  const legacy = legacyFeatureGroups ?? {};
  const hasLegacy = Object.keys(legacy).length > 0;
  const hasArch = Boolean(archParse.config);

  if (hasArch) {
    const diagnostics: ArchConfigDiagnostic[] = [];
    if (hasLegacy) {
      diagnostics.push(
        diagnostic(
          {
            code: 'legacy-feature-groups-ignored',
            message:
              'jmix-navigator.yml is authoritative; jmixNavigator.featureGroups from workspace settings are ignored',
            path: 'contexts',
          },
          configPath,
        ),
      );
    }
    const flat = flattenLegacyGroups(legacy);
    const migrationPreviewYaml =
      flat.length > 0
        ? yaml.dump(
            {
              schemaVersion: ARCH_CONFIG_SCHEMA_VERSION,
              contexts: Object.fromEntries(
                flat.map(({ name, prefixes }) => [
                  name.replace(/[@/\\]/g, '-'),
                  { packages: prefixes.map((p) => (p.endsWith('.**') ? p : `${p}.**`)) },
                ]),
              ),
            },
            { lineWidth: 120, noRefs: true },
          )
        : undefined;

    return {
      authoritative: 'jmix-navigator.yml',
      diagnostics,
      migrationPreviewYaml,
      effectiveFeatureGroups: {},
    };
  }

  if (hasLegacy) {
    return {
      authoritative: 'legacy-feature-groups',
      diagnostics: [],
      effectiveFeatureGroups: legacy,
    };
  }

  return {
    authoritative: 'none',
    diagnostics: [],
    effectiveFeatureGroups: {},
  };
}