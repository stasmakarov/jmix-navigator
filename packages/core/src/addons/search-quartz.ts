import { readFileSync } from 'node:fs';
import path from 'node:path';

import { discoverConfigFilesForModules } from '../config/discover-config-files.js';
import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { discoverGradleModules } from '../discovery/gradle-modules.js';
import { scanProject } from '../discovery/scan-project.js';
import type { GradleModuleInfo, ProjectScanResult } from '../model/index.js';
import {
  isProductionMainSourcePath,
  moduleIdForPath,
  normalizeWorkspaceRelativePath,
} from '../modules/module-paths.js';
import { childTokens, findNodesByName, firstChild, provenanceFromNode } from '../scanner/java/cst-helpers.js';
import { collectAnnotations, hasAnnotation } from '../scanner/java/annotations.js';
import { annotationMemberStrings } from '../scanner/java/annotation-values.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';

export interface SearchQuartzSourceRef {
  file: string;
  line: number;
}

export interface JmixSearchIndexFact {
  indexedEntity?: string;
  indexName?: string;
  source: SearchQuartzSourceRef;
  gradleModuleId?: string;
}

export interface SearchFieldMappingFact {
  kind: 'auto-mapped' | 'manual-mapping';
  detail: string;
  source: SearchQuartzSourceRef;
  gradleModuleId?: string;
}

export interface JmixSearchConfigKeyFact {
  key: string;
  source: SearchQuartzSourceRef;
  gradleModuleId?: string;
}

export interface QuartzJobFact {
  kind: 'implements-job' | 'extends-quartz-job-bean';
  className: string;
  source: SearchQuartzSourceRef;
  gradleModuleId?: string;
}

export interface QuartzBeanRegistrationFact {
  beanMethod: string;
  returnType: string;
  source: SearchQuartzSourceRef;
  gradleModuleId?: string;
}

export interface QuartzCronExpressionFact {
  cronExpression: string;
  source: SearchQuartzSourceRef;
  gradleModuleId?: string;
}

export interface JmixQuartzConfigKeyFact {
  key: string;
  source: SearchQuartzSourceRef;
  gradleModuleId?: string;
}

export interface SearchQuartzScanResult {
  searchIndexes: JmixSearchIndexFact[];
  searchFieldMappings: SearchFieldMappingFact[];
  searchConfigKeys: JmixSearchConfigKeyFact[];
  quartzJobs: QuartzJobFact[];
  quartzBeanRegistrations: QuartzBeanRegistrationFact[];
  quartzCronExpressions: QuartzCronExpressionFact[];
  quartzConfigKeys: JmixQuartzConfigKeyFact[];
}

export interface ScanSearchAndQuartzOptions {
  respectCursorIgnore?: boolean;
}

function readTextSafe(abs: string): string | null {
  try {
    return readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
}

function lineNumberAtIndex(source: string, index: number): number {
  return source.slice(0, index).split('\n').length;
}

function refAtLine(file: string, line: number): SearchQuartzSourceRef {
  return { file: normalizeWorkspaceRelativePath(file), line };
}

interface YamlPathFrame {
  indent: number;
  segment: string;
}

function isYamlMappingOpener(valuePart: string): boolean {
  const v = valuePart.trim();
  return v === '' || v === '{}' || v === '[]' || v === '|' || v === '>' || v === '|-' || v === '>-';
}

function emitJmixConfigLeaf(
  dottedPath: string,
  lineNo: number,
  file: string,
  gradleModuleId: string | undefined,
  out: SearchQuartzScanResult,
): void {
  if (dottedPath.startsWith('jmix.search.')) {
    out.searchConfigKeys.push({
      key: dottedPath,
      source: refAtLine(file, lineNo),
      gradleModuleId,
    });
    return;
  }
  if (dottedPath.startsWith('jmix.quartz.')) {
    out.quartzConfigKeys.push({
      key: dottedPath,
      source: refAtLine(file, lineNo),
      gradleModuleId,
    });
  }
}

/** Indentation-based YAML walk: emit only scalar leaves under jmix.search.* / jmix.quartz.* */
function scanYamlJmixConfigKeys(
  content: string,
  file: string,
  gradleModuleId: string | undefined,
  out: SearchQuartzScanResult,
): void {
  const lines = content.split(/\r?\n/);
  const stack: YamlPathFrame[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const indent = line.length - line.trimStart().length;
    while (stack.length > 0 && stack[stack.length - 1]!.indent >= indent) {
      stack.pop();
    }

    const kv = trimmed.match(/^(['"]?)([A-Za-z0-9][A-Za-z0-9._-]*)\1\s*:\s*(.*)$/);
    if (!kv) {
      continue;
    }
    const segment = kv[2]!;
    const valuePart = kv[3] ?? '';

    if (segment.includes('.') && stack.length === 0 && !isYamlMappingOpener(valuePart)) {
      emitJmixConfigLeaf(segment, lineNo, file, gradleModuleId, out);
      continue;
    }

    const pathParts = stack.map((f) => f.segment);
    pathParts.push(segment);
    const dottedPath = pathParts.join('.');

    if (isYamlMappingOpener(valuePart)) {
      stack.push({ indent, segment });
      continue;
    }

    emitJmixConfigLeaf(dottedPath, lineNo, file, gradleModuleId, out);
  }
}

function scanConfigContent(
  content: string,
  file: string,
  gradleModuleId: string | undefined,
  out: SearchQuartzScanResult,
): void {
  const lower = file.toLowerCase();
  const isYaml = lower.endsWith('.yml') || lower.endsWith('.yaml');

  if (isYaml) {
    scanYamlJmixConfigKeys(content, file, gradleModuleId, out);
    return;
  }

  for (let i = 0; i < content.split('\n').length; i++) {
    const line = content.split('\n')[i] ?? '';
    const lineNo = i + 1;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq < 0) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    if (key.startsWith('jmix.search.')) {
      out.searchConfigKeys.push({
        key,
        source: refAtLine(file, lineNo),
        gradleModuleId,
      });
    }
    if (key.startsWith('jmix.quartz.')) {
      out.quartzConfigKeys.push({
        key,
        source: refAtLine(file, lineNo),
        gradleModuleId,
      });
    }
  }
}

function scanJavaSource(
  source: string,
  file: string,
  gradleModuleId: string | undefined,
  out: SearchQuartzScanResult,
): void {
  const cronRe = /CronScheduleBuilder\s*\.\s*cronSchedule\s*\(\s*"([^"]+)"/g;
  for (const match of source.matchAll(cronRe)) {
    const idx = match.index ?? 0;
    out.quartzCronExpressions.push({
      cronExpression: match[1]!,
      source: refAtLine(file, lineNumberAtIndex(source, idx)),
      gradleModuleId,
    });
  }

  const parsed = parseJavaSource(source, file);
  if (!parsed.ok) {
    scanJavaWithRegex(source, file, gradleModuleId, out);
    return;
  }

  const ctx = buildCompilationUnitContext(parsed.cst);
  const classDecls = findNodesByName(parsed.cst, 'classDeclaration');
  const interfaceDecls = findNodesByName(parsed.cst, 'interfaceDeclaration');

  const visitType = (decl: import('java-parser').CstNode, isInterface: boolean) => {
    const normal = isInterface
      ? firstChild(decl, 'normalInterfaceDeclaration')
      : firstChild(decl, 'normalClassDeclaration');
    if (!normal) {
      return;
    }

    const typeId = firstChild(normal, 'typeIdentifier');
    const className = childTokens(typeId, 'Identifier')[0]?.image;
    if (!className) {
      return;
    }

    const modifiers = (decl.children.classModifier ??
      decl.children.interfaceModifier ??
      []) as never[];
    const annotations = collectAnnotations(modifiers, source);

    const searchAnn =
      hasAnnotation(annotations, 'JmixEntitySearchIndex') ??
      annotations.find((a) => a.simpleName === 'JmixEntitySearchIndex');
    if (searchAnn) {
      const entityMembers = annotationMemberStrings(searchAnn, 'entity', source);
      const indexName = searchAnn.members.get('indexName') ?? searchAnn.members.get('value');
      const entityRaw = entityMembers[0] ?? searchAnn.classLiteralMembers.get('entity');
      const indexedEntity = entityRaw
        ? resolveJavaTypeName(entityRaw.replace(/\.class$/, ''), ctx)
        : undefined;
      const prov = provenanceFromNode(searchAnn.node, file);
      out.searchIndexes.push({
        indexedEntity,
        indexName,
        source: { file: prov.file, line: prov.line ?? 1 },
        gradleModuleId,
      });
    }

    if (!isInterface) {
      const headerLine = classHeaderLine(source, className);
      if (headerLine) {
        if (/implements\s+[\w\s,.]*\bJob\b/.test(headerLine.text)) {
          out.quartzJobs.push({
            kind: 'implements-job',
            className,
            source: refAtLine(file, headerLine.line),
            gradleModuleId,
          });
        }
        if (/extends\s+[\w.]*QuartzJobBean\b/.test(headerLine.text)) {
          out.quartzJobs.push({
            kind: 'extends-quartz-job-bean',
            className,
            source: refAtLine(file, headerLine.line),
            gradleModuleId,
          });
        }
      }
    }

    const methods = [
      ...findNodesByName(decl, 'methodDeclaration'),
      ...findNodesByName(decl, 'interfaceMethodDeclaration'),
    ];
    for (const method of methods) {
      const methodModifiers = (method.children.methodModifier ??
        method.children.interfaceMethodModifier ??
        []) as never[];
      const methodAnnotations = collectAnnotations(methodModifiers, source);
      const auto = hasAnnotation(methodAnnotations, 'AutoMappedField');
      if (auto) {
        const prov = provenanceFromNode(auto.node, file);
        const include = auto.members.get('include') ?? auto.members.get('exclude') ?? '';
        out.searchFieldMappings.push({
          kind: 'auto-mapped',
          detail: include || 'AutoMappedField',
          source: { file: prov.file, line: prov.line ?? 1 },
          gradleModuleId,
        });
      }
      const manual = hasAnnotation(methodAnnotations, 'ManualMappingDefinition');
      if (manual) {
        const prov = provenanceFromNode(manual.node, file);
        out.searchFieldMappings.push({
          kind: 'manual-mapping',
          detail: 'ManualMappingDefinition',
          source: { file: prov.file, line: prov.line ?? 1 },
          gradleModuleId,
        });
      }

      const beanAnn = hasAnnotation(methodAnnotations, 'Bean');
      if (beanAnn) {
        const returnType = methodReturnTypeText(method, source);
        if (returnType.includes('JobDetail') || returnType.includes('Trigger')) {
          const methodName = methodNameFromDeclaration(method);
          const prov = provenanceFromNode(method, file);
          out.quartzBeanRegistrations.push({
            beanMethod: methodName,
            returnType,
            source: { file: prov.file, line: prov.line ?? 1 },
            gradleModuleId,
          });
        }
      }
    }
  };

  for (const decl of classDecls) {
    visitType(decl, false);
  }
  for (const decl of interfaceDecls) {
    visitType(decl, true);
  }
}

function scanJavaWithRegex(
  source: string,
  file: string,
  gradleModuleId: string | undefined,
  out: SearchQuartzScanResult,
): void {
  const idxAnn = source.match(/@JmixEntitySearchIndex\b/);
  if (idxAnn && idxAnn.index !== undefined) {
    const snippet = source.slice(idxAnn.index, idxAnn.index + 200);
    const entity = snippet.match(/entity\s*=\s*([\w.]+)\.class/);
    const indexName = snippet.match(/indexName\s*=\s*"([^"]+)"/);
    out.searchIndexes.push({
      indexedEntity: entity?.[1],
      indexName: indexName?.[1],
      source: refAtLine(file, lineNumberAtIndex(source, idxAnn.index)),
      gradleModuleId,
    });
  }
  if (/implements\s+[\w.]*Job\b/.test(source)) {
    const m = source.match(/class\s+(\w+)/);
    out.quartzJobs.push({
      kind: 'implements-job',
      className: m?.[1] ?? 'unknown',
      source: refAtLine(file, lineNumberAtIndex(source, source.search(/implements\s+[\w.]*Job\b/))),
      gradleModuleId,
    });
  }
  if (/extends\s+[\w.]*QuartzJobBean\b/.test(source)) {
    const m = source.match(/class\s+(\w+)/);
    out.quartzJobs.push({
      kind: 'extends-quartz-job-bean',
      className: m?.[1] ?? 'unknown',
      source: refAtLine(file, lineNumberAtIndex(source, source.search(/extends\s+[\w.]*QuartzJobBean\b/))),
      gradleModuleId,
    });
  }
}

function classHeaderLine(source: string, className: string): { line: number; text: string } | undefined {
  const marker = `class ${className}`;
  const idx = source.indexOf(marker);
  if (idx < 0) {
    return undefined;
  }
  const brace = source.indexOf('{', idx);
  const end = brace < 0 ? source.length : brace;
  const line = lineNumberAtIndex(source, idx);
  return { line, text: source.slice(idx, end).replace(/\s+/g, ' ') };
}

function methodReturnTypeText(method: import('java-parser').CstNode, source: string): string {
  const header = firstChild(method, 'methodHeader');
  const declarator = firstChild(header, 'methodDeclarator');
  if (!header?.location || !declarator?.location) {
    return '';
  }
  const start = header.location.startOffset ?? 0;
  const nameStart = declarator.location.startOffset ?? start;
  return source
    .slice(start, nameStart)
    .replace(/\b(public|protected|private|static|final)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function methodNameFromDeclaration(method: import('java-parser').CstNode): string {
  const header = firstChild(method, 'methodHeader');
  const declarator = firstChild(header, 'methodDeclarator') ?? firstChild(method, 'methodDeclarator');
  const id = childTokens(declarator, 'Identifier')[0]?.image;
  return id ?? 'unknown';
}

async function resolveGradleModules(
  workspaceRoot: string,
  model?: ProjectScanResult,
): Promise<GradleModuleInfo[]> {
  if (model) {
    return model.modules as GradleModuleInfo[];
  }
  const { modules } = await discoverGradleModules(workspaceRoot);
  return modules;
}

function emptyResult(): SearchQuartzScanResult {
  return {
    searchIndexes: [],
    searchFieldMappings: [],
    searchConfigKeys: [],
    quartzJobs: [],
    quartzBeanRegistrations: [],
    quartzCronExpressions: [],
    quartzConfigKeys: [],
  };
}

function sortScanResult(result: SearchQuartzScanResult): void {
  const bySource = <T extends { source: SearchQuartzSourceRef }>(a: T, b: T) =>
    a.source.file.localeCompare(b.source.file) || a.source.line - b.source.line;
  result.searchIndexes.sort(
    (a, b) =>
      (a.indexName ?? '').localeCompare(b.indexName ?? '') || bySource(a, b),
  );
  result.searchFieldMappings.sort((a, b) => bySource(a, b) || a.kind.localeCompare(b.kind));
  result.searchConfigKeys.sort((a, b) => a.key.localeCompare(b.key) || bySource(a, b));
  result.quartzJobs.sort((a, b) => a.className.localeCompare(b.className) || bySource(a, b));
  result.quartzBeanRegistrations.sort((a, b) => a.beanMethod.localeCompare(b.beanMethod) || bySource(a, b));
  result.quartzCronExpressions.sort(
    (a, b) => a.cronExpression.localeCompare(b.cronExpression) || bySource(a, b),
  );
  result.quartzConfigKeys.sort((a, b) => a.key.localeCompare(b.key) || bySource(a, b));
}

export async function scanSearchAndQuartzAddons(
  workspaceRoot: string,
  model?: ProjectScanResult,
  options: ScanSearchAndQuartzOptions = {},
): Promise<SearchQuartzScanResult> {
  const respectCursorIgnore = options.respectCursorIgnore ?? true;
  const root = path.resolve(workspaceRoot);
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(root) : undefined;
  const resolvedModel = model ?? (await scanProject(root));
  const modules = await resolveGradleModules(root, resolvedModel);
  const out = emptyResult();

  for (const mod of modules) {
    for (const javaFile of mod.discoveredFiles.javaFiles) {
      if (!isProductionMainSourcePath(javaFile)) {
        continue;
      }
      if (ignoreRules && isPathIgnored(javaFile, ignoreRules)) {
        continue;
      }
      const source = readTextSafe(path.join(root, javaFile));
      if (!source) {
        continue;
      }
      scanJavaSource(source, javaFile, mod.id, out);
    }
  }

  const configFiles = discoverConfigFilesForModules(root, modules, ignoreRules).filter(
    (f) => !f.ignored,
  );
  for (const cfg of configFiles) {
    if (ignoreRules && isPathIgnored(cfg.repoRelativePath, ignoreRules)) {
      continue;
    }
    const content = readTextSafe(path.join(root, cfg.repoRelativePath));
    if (!content) {
      continue;
    }
    scanConfigContent(content, cfg.repoRelativePath, cfg.moduleId, out);
  }

  for (const fact of [
    ...out.searchIndexes,
    ...out.searchFieldMappings,
    ...out.searchConfigKeys,
    ...out.quartzJobs,
    ...out.quartzBeanRegistrations,
    ...out.quartzCronExpressions,
    ...out.quartzConfigKeys,
  ]) {
    fact.source.file = normalizeWorkspaceRelativePath(fact.source.file);
    if (!fact.gradleModuleId) {
      fact.gradleModuleId = moduleIdForPath(fact.source.file, modules);
    }
  }

  sortScanResult(out);
  return out;
}