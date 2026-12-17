import type { CstNode } from 'java-parser';

import { childTokens, firstChild, joinTypeNameTokens } from './cst-helpers.js';

export interface JavaCompilationUnitContext {
  packageName: string;
  singleImports: Map<string, string>;
  wildcardPackages: string[];
}

function packageOrTypeName(node: CstNode | undefined): string {
  if (!node) {
    return '';
  }
  return joinTypeNameTokens(node);
}

export function buildCompilationUnitContext(root: CstNode): JavaCompilationUnitContext {
  const ordinary = firstChild<CstNode>(root, 'ordinaryCompilationUnit');
  let packageName = '';
  const singleImports = new Map<string, string>();
  const wildcardPackages: string[] = [];

  if (!ordinary) {
    return { packageName, singleImports, wildcardPackages };
  }

  const pkgDecl = firstChild<CstNode>(ordinary, 'packageDeclaration');
  if (pkgDecl) {
    const pkgNameNode = firstChild<CstNode>(pkgDecl, 'packageName');
    if (pkgNameNode) {
      packageName = packageOrTypeName(pkgNameNode);
    } else {
      const ids = childTokens(pkgDecl, 'Identifier');
      if (ids.length > 0) {
        packageName = ids.map((t) => t.image).join('.');
      }
    }
  }

  for (const imp of (ordinary.children.importDeclaration ?? []) as CstNode[]) {
    const stars = childTokens(imp, 'Star');
    const pkgNode = firstChild<CstNode>(imp, 'packageOrTypeName');
  const fqn = packageOrTypeName(pkgNode);
    if (stars.length > 0) {
      wildcardPackages.push(fqn);
      continue;
    }
    const simple = fqn.split('.').pop();
    if (simple) {
      singleImports.set(simple, fqn);
    }
  }

  return { packageName, singleImports, wildcardPackages };
}

const JAVA_LANG_SIMPLE_TYPES = new Set([
  'String',
  'Integer',
  'Long',
  'Boolean',
  'Double',
  'Float',
  'Short',
  'Byte',
  'Character',
  'Object',
  'Number',
]);

export function resolveJavaTypeName(
  typeRef: string,
  ctx: JavaCompilationUnitContext,
): string {
  const trimmed = typeRef.trim();
  if (!trimmed) {
    return trimmed;
  }
  if (trimmed.includes('.')) {
    return trimmed;
  }
  const fromImport = ctx.singleImports.get(trimmed);
  if (fromImport) {
    return fromImport;
  }
  if (JAVA_LANG_SIMPLE_TYPES.has(trimmed)) {
    return `java.lang.${trimmed}`;
  }
  if (ctx.packageName) {
    return `${ctx.packageName}.${trimmed}`;
  }
  return trimmed;
}