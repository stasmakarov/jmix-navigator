import type { CstNode } from 'java-parser';

import { findNodesByName, firstChild, isToken, sliceSource, walkCst } from './cst-helpers.js';
import type { ParsedAnnotation } from './annotations.js';

const WILDCARD = '*';

export function isWildcardRef(value: string | undefined): boolean {
  if (value === undefined) {
    return false;
  }
  const t = value.trim();
  return t === WILDCARD || t === '"*"' || t === "'*'";
}

export function hasWildcardInList(values: string[]): boolean {
  return values.some((v) => isWildcardRef(v));
}

/** Extract string tokens from an annotation member (scalar or array). */
export function annotationMemberStrings(
  ann: ParsedAnnotation,
  memberName: string,
  source: string,
): string[] {
  const fromCst = extractMemberStringsFromAnnotationNode(ann.node, memberName, source);
  if (fromCst !== undefined) {
    return fromCst;
  }
  const single = ann.members.get(memberName);
  if (single !== undefined) {
    return splitMemberValue(single);
  }
  const classLit = ann.classLiteralMembers.get(memberName);
  if (classLit !== undefined) {
    return [classLit.trim()];
  }
  return [];
}

function extractMemberStringsFromAnnotationNode(
  node: CstNode,
  memberName: string,
  source: string,
): string[] | undefined {
  const pairs = firstChild<CstNode>(node, 'elementValuePairList');
  if (pairs) {
    for (const pair of (pairs.children.elementValuePair ?? []) as CstNode[]) {
      const idTok = (pair.children.Identifier ?? [])[0] as { image?: string } | undefined;
      if (idTok?.image !== memberName) {
        continue;
      }
      const valueNode = firstChild<CstNode>(pair, 'elementValue');
      if (!valueNode) {
        return [];
      }
      return extractStringListFromElementValue(valueNode, source);
    }
  }
  if (memberName === 'value') {
    const singleValue = firstChild<CstNode>(node, 'elementValue');
    if (singleValue) {
      return extractStringListFromElementValue(singleValue, source);
    }
  }
  return undefined;
}

function splitMemberValue(raw: string): string[] {
  const t = raw.trim();
  if (t.startsWith('{') && t.endsWith('}')) {
    return splitArrayInitializerText(t);
  }
  const one = normalizeAnnotationToken(t);
  return one ? [one] : [];
}

/** Split `{ "a", "b", }` without dropping later elements or choking on a trailing comma. */
function splitArrayInitializerText(raw: string): string[] {
  const inner = raw.trim().slice(1, -1);
  const values: string[] = [];
  let current = '';
  let quote: '"' | "'" | undefined;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < inner.length) {
        current += inner[i + 1]!;
        i++;
        continue;
      }
      if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ',') {
      const token = normalizeAnnotationToken(current);
      if (token) {
        values.push(token);
      }
      current = '';
      continue;
    }
    current += ch;
  }
  const last = normalizeAnnotationToken(current);
  if (last) {
    values.push(last);
  }
  return values;
}

function normalizeAnnotationToken(token: string): string {
  let t = token.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    t = t.slice(1, -1);
  }
  const dot = t.lastIndexOf('.');
  if (dot >= 0 && /^[A-Z_][A-Z0-9_]*$/.test(t.slice(dot + 1))) {
    return t.slice(dot + 1);
  }
  return t;
}

function extractStringListFromElementValue(valueNode: CstNode, source: string): string[] {
  const arrayInit =
    findNodesByName(valueNode, 'elementValueArrayInitializer')[0] ??
    findNodesByName(valueNode, 'elementValueArray')[0];
  if (arrayInit) {
    const values = stringsFromArrayInitializer(arrayInit, source);
    if (values.length > 0) {
      return values;
    }
    const raw = sliceSource(arrayInit, source).trim();
    if (raw.startsWith('{') && raw.endsWith('}')) {
      return splitMemberValue(raw);
    }
    return [];
  }
  const lit = sliceSource(valueNode, source).trim();
  if (lit.startsWith('{') && lit.endsWith('}')) {
    return splitMemberValue(lit);
  }
  const stringLit = firstStringLiteral(valueNode);
  if (stringLit !== undefined) {
    return [stringLit];
  }
  const one = normalizeAnnotationToken(lit);
  return one ? [one] : [];
}

function stringsFromArrayInitializer(arrayInit: CstNode, source: string): string[] {
  const list = firstChild<CstNode>(arrayInit, 'elementValueList') ?? arrayInit;
  const elements = (list.children.elementValue ?? []) as CstNode[];
  const values: string[] = [];
  for (const element of elements) {
    const extracted = extractStringListFromElementValue(element, source);
    values.push(...extracted);
  }
  return values;
}

function firstStringLiteral(node: CstNode): string | undefined {
  let found: string | undefined;
  walkCst(node, (n) => {
    if (found !== undefined) {
      return;
    }
    if (isToken(n) && n.tokenType?.name === 'StringLiteral') {
      found = unquote(n.image);
    }
  });
  return found;
}

function unquote(image: string): string {
  if (
    (image.startsWith('"') && image.endsWith('"')) ||
    (image.startsWith("'") && image.endsWith("'"))
  ) {
    return image.slice(1, -1);
  }
  return image;
}

export function annotationsBySimpleName(
  annotations: ParsedAnnotation[],
  simpleName: string,
): ParsedAnnotation[] {
  return annotations.filter((a) => a.simpleName === simpleName);
}
