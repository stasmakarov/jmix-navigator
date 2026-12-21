import type { AnnotationCstNode, CstNode, IToken } from 'java-parser';

import {
  childTokens,
  findNodesByName,
  firstChild,
  isToken,
  joinTypeNameTokens,
  sliceSource,
  walkCst,
} from './cst-helpers.js';

export interface ParsedAnnotation {
  simpleName: string;
  qualifiedName: string;
  members: Map<string, string>;
  classLiteralMembers: Map<string, string>;
  node: AnnotationCstNode;
}

function annotationTypeNames(annotation: AnnotationCstNode): {
  simpleName: string;
  qualifiedName: string;
} {
  const typeName = firstChild<CstNode>(annotation, 'typeName');
  const qualifiedName = typeName ? joinTypeNameTokens(typeName) : '';
  const parts = qualifiedName.split('.');
  const simpleName = parts[parts.length - 1] ?? qualifiedName;
  return { simpleName, qualifiedName };
}

function elementValueIsArray(valueNode: CstNode): boolean {
  return (
    findNodesByName(valueNode, 'elementValueArrayInitializer').length > 0 ||
    findNodesByName(valueNode, 'elementValueArray').length > 0
  );
}

function literalFromElementValue(valueNode: CstNode, source: string): string | undefined {
  const text = sliceSource(valueNode, source);
  // Array initializers must keep every element; the first string literal is not the whole value.
  if (elementValueIsArray(valueNode)) {
    return undefined;
  }
  let stringToken: IToken | undefined;
  walkCst(valueNode, (n) => {
    if (stringToken) {
      return;
    }
    if (isToken(n) && n.tokenType?.name === 'StringLiteral') {
      stringToken = n;
    }
  });
  if (stringToken) {
    return unquoteString(stringToken.image);
  }
  // Numeric literals
  for (const key of [
    'IntegerLiteral',
    'FloatingPointLiteral',
    'BooleanLiteral',
    'CharacterLiteral',
  ] as const) {
    walkCst(valueNode, (n) => {
      if (isToken(n) && n.tokenType?.name === key) {
        return;
      }
    });
  }
  const intLit = findLiteralToken(valueNode, 'IntegerLiteral');
  if (intLit) {
    return intLit.image;
  }
  const floatLit = findLiteralToken(valueNode, 'FloatingPointLiteral');
  if (floatLit) {
    return floatLit.image;
  }
  const boolLit = findLiteralToken(valueNode, 'BooleanLiteral');
  if (boolLit) {
    return boolLit.image;
  }
  if (text && !text.includes('(') && !text.includes('{')) {
    return text;
  }
  return undefined;
}

function findLiteralToken(node: CstNode, tokenName: string): IToken | undefined {
  let found: IToken | undefined;
  walkCst(node, (n) => {
    if (found) {
      return;
    }
    if (isToken(n) && n.tokenType?.name === tokenName) {
      found = n;
    }
  });
  return found;
}

function unquoteString(image: string): string {
  if (
    (image.startsWith('"') && image.endsWith('"')) ||
    (image.startsWith("'") && image.endsWith("'"))
  ) {
    return image.slice(1, -1);
  }
  return image;
}

function classLiteralFromElementValue(valueNode: CstNode, source: string): string | undefined {
  const suffix = findNodesByName(valueNode, 'classLiteralSuffix')[0];
  if (!suffix) {
    return undefined;
  }
  const parent = valueNode;
  const text = sliceSource(parent, source);
  const classIdx = text.lastIndexOf('.class');
  if (classIdx <= 0) {
    return undefined;
  }
  return text.slice(0, classIdx).trim();
}

export function parseAnnotations(
  annotationNodes: AnnotationCstNode[],
  source: string,
): ParsedAnnotation[] {
  const parsed: ParsedAnnotation[] = [];
  for (const node of annotationNodes) {
    const { simpleName, qualifiedName } = annotationTypeNames(node);
    const members = new Map<string, string>();
    const classLiteralMembers = new Map<string, string>();

    const pairList = firstChild<CstNode>(node, 'elementValuePairList');
    if (pairList) {
      const pairs = (pairList.children.elementValuePair ?? []) as CstNode[];
      for (const pair of pairs) {
        const idTok = childTokens(pair, 'Identifier')[0];
        const valueNode = firstChild<CstNode>(pair, 'elementValue');
        if (!idTok || !valueNode) {
          continue;
        }
        const key = idTok.image;
        const classLit = classLiteralFromElementValue(valueNode, source);
        if (classLit !== undefined) {
          classLiteralMembers.set(key, classLit);
          continue;
        }
        const lit = literalFromElementValue(valueNode, source);
        if (lit !== undefined) {
          members.set(key, lit);
        } else {
          const raw = sliceSource(valueNode, source).trim();
          if (raw) {
            members.set(key, raw);
          }
        }
      }
    }

    const singleValue = firstChild<CstNode>(node, 'elementValue');
    if (singleValue && members.size === 0 && classLiteralMembers.size === 0) {
      const lit = literalFromElementValue(singleValue, source);
      if (lit !== undefined) {
        members.set('value', lit);
      } else {
        const raw = sliceSource(singleValue, source).trim();
        if (raw) {
          members.set('value', raw);
        }
      }
    }

    parsed.push({ simpleName, qualifiedName, members, classLiteralMembers, node });
  }
  return parsed;
}

export function collectAnnotations(
  modifierNodes: CstNode[] | undefined,
  source: string,
): ParsedAnnotation[] {
  if (!modifierNodes?.length) {
    return [];
  }
  const raw: AnnotationCstNode[] = [];
  for (const mod of modifierNodes) {
    for (const ann of (mod.children.annotation ?? []) as AnnotationCstNode[]) {
      raw.push(ann);
    }
  }
  return parseAnnotations(raw, source);
}

export function hasAnnotation(
  annotations: ParsedAnnotation[],
  simpleName: string,
): ParsedAnnotation | undefined {
  return annotations.find((a) => a.simpleName === simpleName);
}

export function isJakartaEntity(ann: ParsedAnnotation): boolean {
  if (ann.simpleName !== 'Entity') {
    return false;
  }
  if (!ann.qualifiedName.includes('.')) {
    return true;
  }
  return (
    ann.qualifiedName.endsWith('.Entity') &&
    (ann.qualifiedName.includes('persistence') || ann.qualifiedName.includes('javax'))
  );
}

export function isJakartaEmbeddable(ann: ParsedAnnotation): boolean {
  if (ann.simpleName !== 'Embeddable') {
    return false;
  }
  if (!ann.qualifiedName.includes('.')) {
    return true;
  }
  return (
    ann.qualifiedName.endsWith('.Embeddable') &&
    (ann.qualifiedName.includes('persistence') || ann.qualifiedName.includes('javax'))
  );
}