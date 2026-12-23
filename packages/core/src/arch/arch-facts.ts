import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import type { GradleModuleInfo, ProjectScanResult } from '../model/index.js';
import { collectAnnotations } from '../scanner/java/annotations.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';
import {
  findNodesByName,
  firstChild,
  provenanceFromNode,
  sliceSource,
} from '../scanner/java/cst-helpers.js';
import { toRepoRelativePath } from '../discovery/paths.js';
import {
  isProductionMainSourcePath,
  normalizeWorkspaceRelativePath,
  moduleIdForPath,
} from '../modules/module-paths.js';
import type { ModuleMapResult } from '../modules/types.js';
import type {
  ArchitectureFacts,
  ArchitectureGraphEdge,
  CollectArchitectureFactsOptions,
  ComponentScanFact,
  JmixModuleAnnotationFact,
  PackageImportGraphEdge,
  PropertySourceFact,
  StarterActivationFact,
} from './types.js';

const AUTO_CONFIG_IMPORTS = 'META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports';

const GENERIC_PACKAGE_ROOTS = new Set([
  'com',
  'org',
  'io',
  'net',
  'java',
  'javax',
  'jakarta',
]);

function isProductionSourcePath(repoRelativePath: string): boolean {
  return isProductionMainSourcePath(repoRelativePath);
}

function readTextSafe(abs: string): string | null {
  try {
    return readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
}

function packageFromJavaPath(repoRelative: string): string | null {
  const m = repoRelative.replace(/\\/g, '/').match(/src\/main\/java\/(.+)\/[^/]+\.java$/);
  if (!m) {
    return null;
  }
  return m[1].replace(/\//g, '.');
}

function gradleModuleIdFromMapId(moduleMapId: string): string {
  return moduleMapId.replace(/^module:/, '');
}

function mapModuleMapEdgeKind(
  moduleMap: ModuleMapResult,
  kind: 'gradleDependsOn' | 'jmixDependsOn',
): ArchitectureGraphEdge[] {
  const edges: ArchitectureGraphEdge[] = [];
  const seen = new Set<string>();
  for (const edge of moduleMap.edges) {
    if (edge.kind !== kind) {
      continue;
    }
    const from = gradleModuleIdFromMapId(edge.from);
    const to = gradleModuleIdFromMapId(edge.to);
    const key = `${from}|${to}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    edges.push({
      from,
      to,
      evidence: edge.evidence.map((ev) => ({
        file: normalizeWorkspaceRelativePath(ev.file),
        line: ev.line,
      })),
    });
  }
  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return edges;
}

function parseJmixModuleAnnotation(
  source: string,
  javaFile: string,
  gradleModuleId: string,
): JmixModuleAnnotationFact | undefined {
  const annIdx = source.indexOf('@JmixModule');
  if (annIdx < 0) {
    return;
  }
  const line = source.slice(0, annIdx).split('\n').length;
  const body = extractAnnotationParenBody(source, annIdx);
  const idMatch = body.match(/\bid\s*=\s*["']([^"']+)["']/);
  const pkg = packageFromJavaPath(javaFile);
  const simpleClass = path.basename(javaFile, '.java');
  const jmixModuleId = idMatch?.[1] ?? (pkg ? pkg : simpleClass);

  const parsed = parseJavaSource(source, javaFile);
  const ctx = parsed.ok ? buildCompilationUnitContext(parsed.cst) : null;
  const hasExplicitDependsOn = /dependsOn\s*=/.test(body);
  let allModules = /\bAllModules\b/.test(body);
  if (!hasExplicitDependsOn) {
    allModules = true;
  }
  const dependsOnBlock = body.match(/dependsOn\s*=\s*\{([^}]*)\}/s)?.[1] ?? '';
  const dependsOnConfigFqns: string[] = [];
  if (!allModules && dependsOnBlock) {
    const refs = dependsOnBlock.match(/[\w.$]+/g) ?? [];
    for (const ref of refs) {
      if (ref === 'class') {
        continue;
      }
      const cleaned = ref.replace(/\.class$/, '').trim();
      if (!cleaned || cleaned === 'AllModules') {
        continue;
      }
      const fqn =
        ctx && !cleaned.includes('.')
          ? resolveJavaTypeName(cleaned, ctx)
          : cleaned;
      dependsOnConfigFqns.push(fqn || cleaned);
    }
  }

  return {
    gradleModuleId,
    jmixModuleId,
    dependsOnConfigFqns,
    allModules,
    file: normalizeWorkspaceRelativePath(javaFile),
    line,
  };
}

function extractAnnotationParenBody(source: string, atIndex: number): string {
  const start = source.indexOf('(', atIndex);
  if (start < 0) {
    return '';
  }
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start + 1, i);
      }
    }
  }
  return '';
}

function extractConfigurationAnnotations(
  source: string,
  javaFile: string,
  gradleModuleId: string,
  componentScans: ComponentScanFact[],
  propertySources: PropertySourceFact[],
  starterActivations: StarterActivationFact[],
): void {
  const parsed = parseJavaSource(source, javaFile);
  if (!parsed.ok) {
    return;
  }
  const classDecls = findNodesByName(parsed.cst, 'classDeclaration');
  for (const classDecl of classDecls) {
    const anns = collectAnnotations(
      (classDecl.children.classModifier ?? []) as import('java-parser').CstNode[],
      source,
    );
    for (const ann of anns) {
      if (ann.simpleName === 'ComponentScan') {
        const basePackages: string[] = [];
        const raw = ann.members.get('basePackages') ?? ann.members.get('value');
        if (raw) {
          for (const part of raw.split(',')) {
            const t = part.replace(/["']/g, '').trim();
            if (t) {
              basePackages.push(t);
            }
          }
        }
        const prov = provenanceFromNode(ann.node, javaFile);
        componentScans.push({
          basePackages,
          file: normalizeWorkspaceRelativePath(javaFile),
          line: prov.line,
          gradleModuleId,
        });
      }
      if (ann.simpleName === 'PropertySource') {
        const name = ann.members.get('name');
        const locations: string[] = [];
        const locRaw = ann.members.get('value') ?? ann.members.get('locations');
        if (locRaw) {
          for (const part of locRaw.split(',')) {
            const t = part.replace(/["']/g, '').trim();
            if (t) {
              locations.push(t);
            }
          }
        }
        const prov = provenanceFromNode(ann.node, javaFile);
        propertySources.push({
          name: name?.replace(/["']/g, ''),
          locations,
          file: normalizeWorkspaceRelativePath(javaFile),
          line: prov.line,
          gradleModuleId,
        });
      }
      if (ann.simpleName === 'AutoConfiguration') {
        const prov = provenanceFromNode(ann.node, javaFile);
        starterActivations.push({
          kind: 'auto-configuration',
          target: classFqnFromClassDeclaration(classDecl, source, javaFile),
          file: normalizeWorkspaceRelativePath(javaFile),
          line: prov.line,
          gradleModuleId,
        });
      }
      if (ann.simpleName === 'Import') {
        const imported: string[] = [];
        const raw = ann.members.get('value') ?? ann.members.get('classes');
        if (raw) {
          for (const part of raw.split(',')) {
            const t = part.replace(/\.class/g, '').replace(/["']/g, '').trim();
            if (t) {
              imported.push(t);
            }
          }
        }
        const prov = provenanceFromNode(ann.node, javaFile);
        for (const target of imported) {
          starterActivations.push({
            kind: 'import',
            target,
            file: normalizeWorkspaceRelativePath(javaFile),
            line: prov.line,
            gradleModuleId,
          });
        }
      }
    }
  }
}

function classFqnFromClassDeclaration(
  classDecl: import('java-parser').CstNode,
  source: string,
  javaFile: string,
): string {
  const pkg = packageFromJavaPath(javaFile) ?? '';
  const normal =
    firstChild(classDecl, 'normalClassDeclaration') ??
    firstChild(classDecl, 'normalInterfaceDeclaration');
  const typeId = normal ? firstChild(normal, 'typeIdentifier') : undefined;
  const simple = typeId ? sliceSource(typeId, source).trim() : path.basename(javaFile, '.java');
  return pkg ? `${pkg}.${simple}` : simple;
}

function collectStarterImportFiles(
  workspaceRoot: string,
  gradleModules: GradleModuleInfo[],
  respectCursorIgnore: boolean,
  starterActivations: StarterActivationFact[],
): void {
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  for (const mod of gradleModules) {
    const importsAbs = path.join(
      workspaceRoot,
      mod.directory,
      'src/main/resources',
      AUTO_CONFIG_IMPORTS,
    );
    if (!existsSync(importsAbs)) {
      continue;
    }
    const res = toRepoRelativePath(importsAbs, workspaceRoot);
    {
      const posix = res.replace(/\\/g, '/');
      if (!isProductionSourcePath(posix)) {
        continue;
      }
      if (ignoreRules && isPathIgnored(posix, ignoreRules)) {
        continue;
      }
      const abs = importsAbs;
      const text = readTextSafe(abs);
      if (!text) {
        continue;
      }
      const lines = text.split(/\r\n|\n|\r/);
      for (let i = 0; i < lines.length; i++) {
        const line = (lines[i] ?? '').trim();
        if (!line || line.startsWith('#')) {
          continue;
        }
        starterActivations.push({
          kind: 'auto-configuration-imports',
          target: line,
          file: normalizeWorkspaceRelativePath(res),
          line: i + 1,
          gradleModuleId: mod.id,
        });
      }
    }
  }
}

function buildPackagePrefixOwners(
  model: ProjectScanResult,
  gradleModules: GradleModuleInfo[],
): { owners: Map<string, string>; prefixes: string[] } {
  const ownerByPrefix = new Map<string, string>();

  const registerPackageTree = (pkg: string, moduleId: string) => {
    const trimmed = pkg.trim();
    if (!trimmed) {
      return;
    }
    const parts = trimmed.split('.');
    for (let i = 1; i <= parts.length; i += 1) {
      const prefix = parts.slice(0, i).join('.');
      if (i === 1 && GENERIC_PACKAGE_ROOTS.has(parts[0]!)) {
        continue;
      }
      const existing = ownerByPrefix.get(prefix);
      if (existing && existing !== moduleId) {
        continue;
      }
      ownerByPrefix.set(prefix, moduleId);
    }
  };

  for (const mod of gradleModules) {
    for (const file of mod.discoveredFiles.javaFiles) {
      if (!isProductionSourcePath(file)) {
        continue;
      }
      const pkg = packageFromJavaPath(file);
      if (pkg) {
        registerPackageTree(pkg, mod.id);
      }
    }
  }

  for (const entity of model.entities) {
    if (entity.package) {
      registerPackageTree(entity.package, entity.moduleId);
    }
  }

  const prefixes = [...ownerByPrefix.keys()].sort((a, b) => b.length - a.length);
  return { owners: ownerByPrefix, prefixes };
}

function ownerModuleForPackage(
  pkg: string,
  owners: Map<string, string>,
  prefixes: string[],
): string | undefined {
  if (owners.has(pkg)) {
    return owners.get(pkg);
  }
  for (const prefix of prefixes) {
    if (pkg === prefix || pkg.startsWith(`${prefix}.`)) {
      return owners.get(prefix);
    }
  }
  return undefined;
}

const EXTERNAL_PACKAGE_PREFIXES = [
  'java.',
  'javax.',
  'jakarta.',
  'kotlin.',
  'org.springframework.',
  'com.sun.',
  'com.vaadin.',
  'io.jmix.',
];

function isExternalPackage(pkg: string, owners: Map<string, string>, prefixes: string[]): boolean {
  if (EXTERNAL_PACKAGE_PREFIXES.some((p) => pkg === p.slice(0, -1) || pkg.startsWith(p))) {
    return !ownerModuleForPackage(pkg, owners, prefixes);
  }
  return false;
}

function buildPackageImportGraph(
  workspaceRoot: string,
  gradleModules: GradleModuleInfo[],
  model: ProjectScanResult,
  respectCursorIgnore: boolean,
): PackageImportGraphEdge[] {
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  const { owners, prefixes } = buildPackagePrefixOwners(model, gradleModules);
  const edgeMap = new Map<string, PackageImportGraphEdge>();

  const addEdge = (
    from: string,
    to: string,
    importedPackage: string,
    resolution: 'resolved' | 'unknown',
    evidence: { file: string; line: number },
  ) => {
    const key = `${from}|${to}|${importedPackage}|${resolution}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.evidence.push(evidence);
    } else {
      edgeMap.set(key, {
        from,
        to,
        importedPackage,
        resolution,
        evidence: [evidence],
      });
    }
  };

  for (const mod of gradleModules) {
    for (const javaFile of mod.discoveredFiles.javaFiles) {
      if (!isProductionSourcePath(javaFile)) {
        continue;
      }
      if (ignoreRules && isPathIgnored(javaFile, ignoreRules)) {
        continue;
      }
      const abs = path.join(workspaceRoot, javaFile);
      const source = readTextSafe(abs);
      if (!source) {
        continue;
      }
      const parsed = parseJavaSource(source, javaFile);
      if (!parsed.ok) {
        continue;
      }
      const ctx = buildCompilationUnitContext(parsed.cst);
      const fileNorm = normalizeWorkspaceRelativePath(javaFile);
      const fromModule = mod.id;

      for (const [simple, fqn] of ctx.singleImports) {
        void simple;
        const pkg = fqn.includes('.') ? fqn.split('.').slice(0, -1).join('.') : fqn;
        if (!pkg || isExternalPackage(pkg, owners, prefixes)) {
          continue;
        }
        const owner = ownerModuleForPackage(pkg, owners, prefixes);
        if (!owner || owner === fromModule) {
          continue;
        }
        const line = lineForImport(source, fqn);
        addEdge(
          fromModule,
          owner,
          pkg,
          'resolved',
          { file: fileNorm, line },
        );
      }

      for (const wildcardPkg of ctx.wildcardPackages) {
        if (!wildcardPkg || isExternalPackage(wildcardPkg, owners, prefixes)) {
          continue;
        }
        const owner = ownerModuleForPackage(wildcardPkg, owners, prefixes);
        if (owner && owner !== fromModule) {
          const line = lineForImport(source, wildcardPkg);
          addEdge(
            fromModule,
            'unknown',
            wildcardPkg,
            'unknown',
            { file: fileNorm, line },
          );
          continue;
        }
        const hasForeignOwner = prefixes.some((prefix) => {
          if (!prefix.startsWith(`${wildcardPkg}.`) && prefix !== wildcardPkg) {
            return false;
          }
          const ownerMod = owners.get(prefix);
          return Boolean(ownerMod && ownerMod !== fromModule);
        });
        if (hasForeignOwner) {
          const line = lineForImport(source, wildcardPkg);
          addEdge(
            fromModule,
            'unknown',
            wildcardPkg,
            'unknown',
            { file: fileNorm, line },
          );
        }
      }
    }
  }

  const edges = [...edgeMap.values()];
  for (const edge of edges) {
    edge.evidence.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  }
  edges.sort(
    (a, b) =>
      a.from.localeCompare(b.from) ||
      a.to.localeCompare(b.to) ||
      a.importedPackage.localeCompare(b.importedPackage),
  );
  return edges;
}

function lineForImport(source: string, pkgOrFqn: string): number {
  const idx = source.indexOf(pkgOrFqn);
  if (idx < 0) {
    return 1;
  }
  return source.slice(0, idx).split('\n').length;
}

export function collectArchitectureFacts(input: {
  workspaceRoot: string;
  moduleMap: ModuleMapResult;
  model: ProjectScanResult;
  gradleModules?: GradleModuleInfo[];
  options?: CollectArchitectureFactsOptions;
}): ArchitectureFacts {
  const respectCursorIgnore = input.options?.respectCursorIgnore ?? true;
  const workspaceRoot = path.resolve(input.workspaceRoot);
  const gradleModules =
    input.gradleModules ??
    input.model.modules.map((m) => m as GradleModuleInfo);

  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : undefined;

  const jmixModuleAnnotations: JmixModuleAnnotationFact[] = [];
  const componentScans: ComponentScanFact[] = [];
  const propertySources: PropertySourceFact[] = [];
  const starterActivations: StarterActivationFact[] = [];

  for (const mod of gradleModules) {
    for (const javaFile of mod.discoveredFiles.javaFiles) {
      if (!isProductionSourcePath(javaFile)) {
        continue;
      }
      if (ignoreRules && isPathIgnored(javaFile, ignoreRules)) {
        continue;
      }
      const abs = path.join(workspaceRoot, javaFile);
      const source = readTextSafe(abs);
      if (!source) {
        continue;
      }
      const jmixAnn = parseJmixModuleAnnotation(source, javaFile, mod.id);
      if (jmixAnn) {
        jmixModuleAnnotations.push(jmixAnn);
      }
      extractConfigurationAnnotations(
        source,
        javaFile,
        mod.id,
        componentScans,
        propertySources,
        starterActivations,
      );
    }
  }

  collectStarterImportFiles(workspaceRoot, gradleModules, respectCursorIgnore, starterActivations);

  const compileGraph = mapModuleMapEdgeKind(input.moduleMap, 'gradleDependsOn');
  const jmixModuleGraph = mapModuleMapEdgeKind(input.moduleMap, 'jmixDependsOn');
  const packageImportGraph = buildPackageImportGraph(
    workspaceRoot,
    gradleModules,
    input.model,
    respectCursorIgnore,
  );

  jmixModuleAnnotations.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.jmixModuleId.localeCompare(b.jmixModuleId),
  );
  componentScans.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  propertySources.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  starterActivations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);

  return {
    jmixModuleAnnotations,
    componentScans,
    propertySources,
    starterActivations,
    compileGraph,
    jmixModuleGraph,
    packageImportGraph,
  };
}

/** Re-export for BP rules: map a file path to Gradle module id. */
export function gradleModuleForFile(file: string, modules: GradleModuleInfo[]): string | undefined {
  return moduleIdForPath(file, modules);
}