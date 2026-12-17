import type { CstNode } from 'java-parser';

import { firstChild, sliceSource } from './cst-helpers.js';

const COLLECTION_SIMPLE_NAMES = new Set([
  'List',
  'Set',
  'Collection',
  'SortedSet',
  'Bag',
]);

/** Slice field/method type text from `unannType` or `unannReferenceType` CST. */
export function typeTextFromUnannType(typeNode: CstNode | undefined, source: string): string {
  if (!typeNode) {
    return '';
  }
  return sliceSource(typeNode, source).replace(/\s+/g, ' ').trim();
}

/**
 * Extract element type from `List<T>`, `java.util.Set<T>`, etc.
 * Returns the first type argument string (may be simple or qualified).
 */
export function extractCollectionElementType(javaType: string): string | undefined {
  const angle = javaType.indexOf('<');
  if (angle < 0) {
    return undefined;
  }
  const base = javaType.slice(0, angle).trim();
  const baseSimple = base.split('.').pop() ?? base;
  if (!COLLECTION_SIMPLE_NAMES.has(baseSimple)) {
    return undefined;
  }
  const inner = extractBalancedGenerics(javaType, angle);
  if (!inner) {
    return undefined;
  }
  const trimmed = inner.trim();
  const comma = findTopLevelComma(trimmed);
  const first = comma >= 0 ? trimmed.slice(0, comma).trim() : trimmed;
  return first || undefined;
}

function extractBalancedGenerics(type: string, openIdx: number): string | undefined {
  let depth = 0;
  for (let i = openIdx; i < type.length; i++) {
    const ch = type[i];
    if (ch === '<') {
      depth++;
    } else if (ch === '>') {
      depth--;
      if (depth === 0) {
        return type.slice(openIdx + 1, i);
      }
    }
  }
  return undefined;
}

function findTopLevelComma(type: string): number {
  let depth = 0;
  for (let i = 0; i < type.length; i++) {
    const ch = type[i];
    if (ch === '<') {
      depth++;
    } else if (ch === '>') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      return i;
    }
  }
  return -1;
}

/** Non-collection reference type (strip generics for relation target default). */
export function eraseToRawType(javaType: string): string {
  const angle = javaType.indexOf('<');
  if (angle < 0) {
    return javaType.trim();
  }
  return javaType.slice(0, angle).trim();
}

export function parseFetchType(annotationMembers: Map<string, string>): 'LAZY' | 'EAGER' | undefined {
  const raw = annotationMembers.get('fetch');
  if (!raw) {
    return undefined;
  }
  if (raw.includes('LAZY')) {
    return 'LAZY';
  }
  if (raw.includes('EAGER')) {
    return 'EAGER';
  }
  return undefined;
}

export function interfaceTypeText(interfaceTypeNode: CstNode, source: string): string {
  return sliceSource(interfaceTypeNode, source).replace(/\s+/g, ' ').trim();
}

export function genericTypeArgumentFromInterface(
  interfaceTypeText: string,
): { rawName: string; idType?: string } {
  const angle = interfaceTypeText.indexOf('<');
  const rawName = angle >= 0 ? interfaceTypeText.slice(0, angle).trim() : interfaceTypeText;
  if (angle < 0) {
    return { rawName };
  }
  const inner = extractBalancedGenerics(interfaceTypeText, angle);
  const idType = inner?.trim().split(/[,\s]/)[0]?.trim();
  return { rawName, idType };
}

export function isEnumClassInterface(rawName: string): boolean {
  const simple = rawName.split('.').pop() ?? rawName;
  return (
    simple === 'EnumClass' ||
    rawName === 'io.jmix.core.metamodel.datatype.EnumClass' ||
    rawName.endsWith('.EnumClass')
  );
}

export function typeIdentifierFromClass(classDecl: CstNode): CstNode | undefined {
  const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
  if (normal) {
    return firstChild(normal, 'typeIdentifier');
  }
  const record = firstChild<CstNode>(classDecl, 'recordDeclaration');
  if (record) {
    return firstChild(record, 'typeIdentifier');
  }
  return undefined;
}