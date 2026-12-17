import type { CstNode, IToken } from 'java-parser';

import type { Provenance } from '../../model/index.js';

export function isToken(node: unknown): node is IToken {
  return (
    typeof node === 'object' &&
    node !== null &&
    'image' in node &&
    'startLine' in node &&
    !('children' in node)
  );
}

export function tokenText(token: IToken): string {
  return token.image;
}

export function getLocatedNode(node: CstNode | undefined): CstNode | undefined {
  if (!node?.location) {
    return undefined;
  }
  return node;
}

export function sliceSource(node: CstNode, source: string): string {
  const loc = node.location;
  if (!loc) {
    return '';
  }
  return source.slice(loc.startOffset, loc.endOffset + 1).trim();
}

export function provenanceFromNode(
  node: CstNode | IToken,
  file: string,
  confidence: Provenance['confidence'] = 'explicit',
): Provenance {
  const line = isToken(node) ? node.startLine : node.location?.startLine ?? 1;
  const endLine = isToken(node) ? node.endLine : node.location?.endLine;
  const column = isToken(node) ? node.startColumn : node.location?.startColumn;
  return {
    file,
    line,
    endLine,
    column,
    confidence,
  };
}

export function walkCst(
  node: unknown,
  visit: (node: CstNode | IToken) => void,
): void {
  if (!node || typeof node !== 'object') {
    return;
  }
  if (isToken(node)) {
    visit(node);
    return;
  }
  const cst = node as CstNode;
  if (cst.name && cst.children) {
    visit(cst);
  }
  if (cst.children) {
    for (const key of Object.keys(cst.children)) {
      const children = (cst.children as Record<string, unknown[]>)[key];
      if (!children) {
        continue;
      }
      for (const child of children) {
        walkCst(child, visit);
      }
    }
  }
}

export function findNodesByName(root: CstNode, name: string): CstNode[] {
  const result: CstNode[] = [];
  walkCst(root, (node) => {
    if (isToken(node)) {
      return;
    }
    if (node.name === name) {
      result.push(node);
    }
  });
  return result;
}

export function firstChild<T extends CstNode>(
  node: CstNode | undefined,
  key: string,
): T | undefined {
  if (!node?.children) {
    return undefined;
  }
  const arr = (node.children as Record<string, T[]>)[key];
  return arr?.[0];
}

export function childTokens(node: CstNode | undefined, key: string): IToken[] {
  if (!node?.children) {
    return [];
  }
  return ((node.children as Record<string, IToken[]>)[key] ?? []).filter(Boolean);
}

export function joinTypeNameTokens(typeNameNode: CstNode): string {
  const identifiers = childTokens(typeNameNode, 'Identifier');
  if (identifiers.length === 0) {
    return '';
  }
  return identifiers.map((t) => t.image).join('.');
}