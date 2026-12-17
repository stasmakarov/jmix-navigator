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
  const single = ann.members.get(memberName);
  if (single !== undefined) {
    return splitMemberValue(single);
  }
  const classLit = ann.classLiteralMembers.get(memberName);
  if (classLit !== undefined) {
    return [classLit.trim()];
  }
  const node = ann.node;
  const pairs = firstChild<CstNode>(node, 'elementValuePairList');
  if (!pairs) {
    return [];
  }
  for (const pair of (pairs.children.elementValuePair ?? []) as CstNode[]) {
    const idTok = (pair.children.Identifier ?? [])[0] as { image?: string } | undefined;
    if (idTok?.image !== memberName) {
      continue;
    }
    const valueNode = firstChild<CstNode>(pair, 'elementValue');
    if (!valueNode) {
      continue;
    }
    return extractStringListFromElementValue(valueNode, source);
  }
  return [];
}

function splitMemberValue(raw: string): string[] {
  const t = raw.trim();
  if (t.startsWith('{') && t.endsWith('}')) {
    return t
      .slice(1, -1)
      .split(',')
      .map((s) => normalizeAnnotationToken(s))
      .filter(Boolean);
  }
  const one = normalizeAnnotationToken(t);
  return one ? [one] : [];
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
  const arrayInit = findNodesByName(valueNode, 'elementValueArray')[0];
  if (arrayInit) {
    const values: string[] = [];
    walkCst(arrayInit, (n) => {
      if (isToken(n) && n.tokenType?.name === 'StringLiteral') {
        values.push(unquote(n.image));
        return;
      }
      if (isToken(n) && n.image && /^[A-Za-z_][\w.]*$/.test(n.image) && n.tokenType?.name !== 'Identifier') {
        return;
      }
      if (isToken(n) && n.tokenType?.name === 'Identifier') {
        const parentText = sliceSource(valueNode, source);
        const idx = parentText.indexOf(n.image);
        if (idx >= 0 && parentText.slice(idx).includes('.')) {
          const slice = parentText.slice(idx).split(/[,\s}]/)[0];
          values.push(normalizeAnnotationToken(slice));
        } else {
          values.push(n.image);
        }
      }
    });
    if (values.length > 0) {
      return values;
    }
  }
  const lit = sliceSource(valueNode, source).trim();
  if (lit.startsWith('{') && lit.endsWith('}')) {
    return splitMemberValue(lit);
  }
  const one = normalizeAnnotationToken(lit);
  return one ? [one] : [];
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