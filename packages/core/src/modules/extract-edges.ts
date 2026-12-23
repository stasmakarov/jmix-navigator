import { readFileSync } from 'node:fs';
import path from 'node:path';

import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import type { GradleModuleInfo, ProjectScanResult, ViewFact } from '../model/index.js';
import { collectAnnotations, hasAnnotation } from '../scanner/java/annotations.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import {
  childTokens,
  findNodesByName,
  firstChild,
  provenanceFromNode,
  sliceSource,
} from '../scanner/java/cst-helpers.js';
import type { ModuleEvidence, ModuleMapEdge, ModuleEdgeKind } from './types.js';

const PRODUCTION_MAIN_RE = /\/src\/main\//i;
const TEST_SOURCE_RE = /\/src\/test\//i;

function isProductionSourcePath(repoRelativePath: string): boolean {
  const posix = repoRelativePath.replace(/\\/g, '/');
  if (TEST_SOURCE_RE.test(posix)) {
    return false;
  }
  return PRODUCTION_MAIN_RE.test(posix);
}

function line1Based(provenance: { file: string; line: number }, detail: string): ModuleEvidence {
  return { file: provenance.file, line: provenance.line, detail };
}

function edgeKey(kind: ModuleEdgeKind, from: string, to: string): string {
  return `${kind}|${from}|${to}`;
}

export interface ExtractModuleEdgesInput {
  workspaceRoot: string;
  gradleModules: GradleModuleInfo[];
  scan: ProjectScanResult;
  respectCursorIgnore: boolean;
}

export function extractModuleEdges(input: ExtractModuleEdgesInput): ModuleMapEdge[] {
  const { workspaceRoot, gradleModules, scan, respectCursorIgnore } = input;
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : undefined;

  const fqnToModuleId = buildFqnToModuleIndex(scan, gradleModules);

  const edgeMap = new Map<string, ModuleMapEdge>();

  const addEdge = (kind: ModuleEdgeKind, from: string, to: string, evidence: ModuleEvidence) => {
    if (from === to) {
      return;
    }
    const key = edgeKey(kind, from, to);
    const existing = edgeMap.get(key);
    if (existing) {
      existing.evidence.push(evidence);
    } else {
      edgeMap.set(key, { from, to, kind, evidence: [evidence] });
    }
  };

  for (const entity of scan.entities) {
    if (entity.superclassFqn) {
      const targetModule = fqnToModuleId.get(entity.superclassFqn);
      if (targetModule && targetModule !== entity.moduleId) {
        addEdge(
          'extends',
          entity.moduleId,
          targetModule,
          line1Based(entity.provenance, `entity ${entity.fqn} extends ${entity.superclassFqn}`),
        );
      }
    }
  }

  const viewByControllerFqn = new Map<string, ViewFact>();
  for (const view of scan.views) {
    if (view.controllerFqn) {
      viewByControllerFqn.set(view.controllerFqn, view);
    }
  }

  for (const mod of gradleModules) {
    for (const javaFile of mod.discoveredFiles.javaFiles) {
      if (!isProductionSourcePath(javaFile)) {
        continue;
      }
      if (ignoreRules && isPathIgnored(javaFile, ignoreRules)) {
        continue;
      }

      const abs = path.join(workspaceRoot, javaFile);
      const source = readTextFileSyncSafe(abs);
      if (source === null) {
        continue;
      }

      extractReplaceEntityEdges(source, javaFile, mod.id, fqnToModuleId, addEdge);
      extractJmixModuleDependsOn(source, javaFile, mod.id, fqnToModuleId, addEdge);
      extractImplementsAndExtendsFromSource(
        source,
        javaFile,
        mod.id,
        fqnToModuleId,
        addEdge,
        viewByControllerFqn,
      );
      extractListenerEdges(source, javaFile, mod.id, fqnToModuleId, addEdge);
    }
  }

  for (const item of scan.menuItems) {
    if (!item.viewId && !item.resolvedViewId) {
      continue;
    }
    const menuMod = findMenuModuleId(item.provenance.file, gradleModules);
    if (!menuMod) {
      continue;
    }
    const viewId = item.resolvedViewId ?? item.viewId;
    if (!viewId) {
      continue;
    }
    const candidates = scan.views.filter((v) => v.viewId === viewId);
    for (const targetView of candidates) {
      if (targetView.moduleId === menuMod) {
        continue;
      }
      addEdge(
        'menuToView',
        menuMod,
        targetView.moduleId,
        line1Based(item.provenance, `menu item ${item.itemId} → view ${viewId}`),
      );
    }
  }

  const edges = [...edgeMap.values()];
  for (const edge of edges) {
    edge.evidence.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.detail.localeCompare(b.detail));
  }
  edges.sort((a, b) =>
    a.kind.localeCompare(b.kind) || a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );
  return edges;
}

function readTextFileSyncSafe(abs: string): string | null {
  try {
    return readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
}

function buildFqnToModuleIndex(
  scan: ProjectScanResult,
  gradleModules: GradleModuleInfo[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const e of scan.entities) {
    map.set(e.fqn, e.moduleId);
  }
  for (const v of scan.views) {
    if (v.controllerFqn) {
      map.set(v.controllerFqn, v.moduleId);
    }
  }
  for (const mod of gradleModules) {
    for (const file of mod.discoveredFiles.javaFiles) {
      if (!isProductionSourcePath(file)) {
        continue;
      }
      const pkg = packageFromJavaPath(file);
      if (!pkg) {
        continue;
      }
      const simple = path.basename(file, '.java');
      map.set(`${pkg}.${simple}`, mod.id);
    }
  }
  return map;
}

function packageFromJavaPath(repoRelative: string): string | null {
  const m = repoRelative.replace(/\\/g, '/').match(/src\/main\/java\/(.+)\/[^/]+\.java$/);
  if (!m) {
    return null;
  }
  return m[1].replace(/\//g, '.');
}

function findMenuModuleId(menuFile: string, modules: GradleModuleInfo[]): string | undefined {
  const posix = menuFile.replace(/\\/g, '/');
  for (const mod of modules) {
    const dir = mod.directory.replace(/\\/g, '/');
    if (posix === dir || posix.startsWith(`${dir}/`)) {
      return mod.id;
    }
  }
  return undefined;
}

function extractReplaceEntityEdges(
  source: string,
  javaFile: string,
  moduleId: string,
  fqnToModuleId: Map<string, string>,
  addEdge: (kind: ModuleEdgeKind, from: string, to: string, evidence: ModuleEvidence) => void,
): void {
  const re = /@ReplaceEntity(?:\s*\(\s*(?:value\s*=\s*)?([^)]+?)\s*\))?/g;
  let m: RegExpExecArray | null;
  const pkg = packageFromJavaPath(javaFile);
  const parsed = parseJavaSource(source, javaFile);
  const ctx = parsed.ok ? buildCompilationUnitContext(parsed.cst) : null;
  while ((m = re.exec(source)) !== null) {
    const line = source.slice(0, m.index).split('\n').length;
    const targetRef = m[1]?.replace(/\.class$/, '').trim();
    if (!targetRef) {
      continue;
    }
    const fqn =
      ctx && !targetRef.includes('.')
        ? resolveJavaTypeName(targetRef, ctx)
        : targetRef.includes('.')
          ? targetRef
          : pkg
            ? `${pkg}.${targetRef}`
            : targetRef;
    const targetModule = fqn ? fqnToModuleId.get(fqn) : undefined;
    if (targetModule && targetModule !== moduleId) {
      addEdge('replacesEntity', moduleId, targetModule, {
        file: javaFile,
        line,
        detail: `@ReplaceEntity(${targetRef})`,
      });
    }
  }
}

function extractJmixModuleDependsOn(
  source: string,
  javaFile: string,
  moduleId: string,
  fqnToModuleId: Map<string, string>,
  addEdge: (kind: ModuleEdgeKind, from: string, to: string, evidence: ModuleEvidence) => void,
): void {
  const annIdx = source.indexOf('@JmixModule');
  if (annIdx < 0) {
    return;
  }
  const line = source.slice(0, annIdx).split('\n').length;
  const block = extractAnnotationBody(source, annIdx);
  const dependsRe = /dependsOn\s*=\s*\{([^}]*)\}/s;
  const match = block.match(dependsRe);
  if (!match) {
    return;
  }
  const parsed = parseJavaSource(source, javaFile);
  const ctx = parsed.ok ? buildCompilationUnitContext(parsed.cst) : null;
  const inner = match[1];
  const classRefs = inner.match(/[\w.]+/g) ?? [];
  for (const ref of classRefs) {
    if (ref === 'class') {
      continue;
    }
    const simple = ref.replace(/\.class$/, '').trim();
    const fqn = ctx ? resolveJavaTypeName(simple, ctx) : simple.includes('.') ? simple : undefined;
    if (!fqn) {
      continue;
    }
    const targetModule = fqnToModuleId.get(fqn);
    if (targetModule && targetModule !== moduleId) {
      addEdge('jmixDependsOn', moduleId, targetModule, {
        file: javaFile,
        line,
        detail: `@JmixModule(dependsOn = ${fqn})`,
      });
    }
  }
}

function extractAnnotationBody(source: string, atIndex: number): string {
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
        return source.slice(start, i + 1);
      }
    }
  }
  return '';
}

function extractImplementsAndExtendsFromSource(
  source: string,
  javaFile: string,
  moduleId: string,
  fqnToModuleId: Map<string, string>,
  addEdge: (kind: ModuleEdgeKind, from: string, to: string, evidence: ModuleEvidence) => void,
  viewByControllerFqn: Map<string, ViewFact>,
): void {
  const parsed = parseJavaSource(source, javaFile);
  if (!parsed.ok) {
    return;
  }
  const ctx = buildCompilationUnitContext(parsed.cst);
  const classDecls = findNodesByName(parsed.cst, 'classDeclaration');
  for (const classDecl of classDecls) {
    const normal = firstChild(classDecl, 'normalClassDeclaration');
    if (!normal) {
      continue;
    }
    const typeId = firstChild(normal, 'typeIdentifier');
    const className = childTokens(typeId, 'Identifier')[0]?.image;
    if (!className) {
      continue;
    }
    const fqn = ctx.packageName ? `${ctx.packageName}.${className}` : className;
    const classProv = provenanceFromNode(typeId ?? classDecl, javaFile);

    const extendsClause = firstChild(normal, 'classExtends');
    if (extendsClause) {
      const classType = firstChild(extendsClause, 'classType');
      if (classType) {
        const extendsText = sliceSource(classType, source).replace(/\s+/g, ' ').trim();
        const superFqn = resolveJavaTypeName(extendsText.split('<')[0]!.trim(), ctx);
        const targetModule = superFqn ? fqnToModuleId.get(superFqn) : undefined;
        if (targetModule && targetModule !== moduleId) {
          const kind: ModuleEdgeKind = viewByControllerFqn.has(fqn) ? 'extends' : 'extends';
          addEdge(kind, moduleId, targetModule, line1Based(classProv, `${fqn} extends ${superFqn}`));
        }
      }
    }

    const impl = firstChild(normal, 'classImplements');
    if (impl) {
      const types = findNodesByName(impl, 'classType');
      for (const classType of types) {
        const text = sliceSource(classType, source).replace(/\s+/g, ' ').trim();
        const ifaceFqn = resolveJavaTypeName(text.split('<')[0]!.trim(), ctx);
        const targetModule = ifaceFqn ? fqnToModuleId.get(ifaceFqn) : undefined;
        if (targetModule && targetModule !== moduleId) {
          addEdge('implements', moduleId, targetModule, line1Based(classProv, `${fqn} implements ${ifaceFqn}`));
        }
      }
    }
  }
}

function extractListenerEdges(
  source: string,
  javaFile: string,
  moduleId: string,
  fqnToModuleId: Map<string, string>,
  addEdge: (kind: ModuleEdgeKind, from: string, to: string, evidence: ModuleEvidence) => void,
): void {
  const parsed = parseJavaSource(source, javaFile);
  if (!parsed.ok) {
    return;
  }
  const ctx = buildCompilationUnitContext(parsed.cst);
  const methods = findNodesByName(parsed.cst, 'methodDeclaration');
  for (const method of methods) {
    const methodMods = (method.children.methodModifier ?? []) as import('java-parser').CstNode[];
    const methodAnns = collectAnnotations(methodMods, source);
    if (
      !hasAnnotation(methodAnns, 'EventListener') &&
      !hasAnnotation(methodAnns, 'TransactionalEventListener')
    ) {
      continue;
    }
    const line = provenanceFromNode(method, javaFile).line;
    const methodText = sliceSource(method, source);
    const paramMatch = methodText.match(/\(([^)]*)\)\s*\{/s);
    const paramClause = paramMatch?.[1]?.trim() ?? '';
    const typeName = paramClause.replace(/\s+\w+\s*$/, '').trim();
    if (!typeName) {
      continue;
    }
    const fqn = resolveJavaTypeName(typeName.split('<')[0]!.trim(), ctx);
    if (!fqn) {
      continue;
    }
    const targetModule = fqnToModuleId.get(fqn);
    if (targetModule && targetModule !== moduleId) {
      addEdge('listensTo', moduleId, targetModule, {
        file: javaFile,
        line,
        detail: `listener parameter ${fqn}`,
      });
    }
  }
}
