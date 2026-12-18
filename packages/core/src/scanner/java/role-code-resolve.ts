import type { CstNode } from 'java-parser';

import { childTokens, firstChild, isToken, sliceSource, walkCst } from './cst-helpers.js';

function unquoteString(image: string): string {
  if (image.length >= 2 && image.startsWith('"') && image.endsWith('"')) {
    return image.slice(1, -1);
  }
  return image;
}

function stringLiteralFromDeclarator(declarator: CstNode, source: string): string | undefined {
  const init = firstChild<CstNode>(declarator, 'variableInitializer');
  if (!init) {
    return undefined;
  }
  let literal: string | undefined;
  walkCst(init, (n) => {
    if (literal) {
      return;
    }
    if (isToken(n) && n.tokenType?.name === 'StringLiteral') {
      literal = unquoteString(n.image);
    }
  });
  if (literal) {
    return literal;
  }
  const text = sliceSource(init, source).trim();
  if (text.startsWith('"') && text.endsWith('"')) {
    return unquoteString(text);
  }
  return undefined;
}

function variableNameFromDeclarator(declarator: CstNode): string | undefined {
  const name = firstChild<CstNode>(declarator, 'variableDeclaratorId');
  if (!name) {
    return undefined;
  }
  return childTokens(name, 'Identifier')[0]?.image;
}

function typeIsString(typeNode: CstNode | undefined, source: string): boolean {
  if (!typeNode) {
    return false;
  }
  const text = sliceSource(typeNode, source).replace(/\s+/g, '');
  return text === 'String' || text.endsWith('.String');
}

function collectFromVariableDeclarators(
  varDecl: CstNode,
  typeNode: CstNode | undefined,
  source: string,
  out: Map<string, string>,
): void {
  if (!typeIsString(typeNode, source)) {
    return;
  }
  for (const declarator of (varDecl.children.variableDeclarator ?? []) as CstNode[]) {
    const name = variableNameFromDeclarator(declarator);
    const value = stringLiteralFromDeclarator(declarator, source);
    if (name && value !== undefined) {
      out.set(name, value);
    }
  }
}

/** `static final String` fields on classes and interface constants with String literal values. */
export function collectOwnerStringConstants(normal: CstNode, source: string): Map<string, string> {
  const out = new Map<string, string>();

  const classBody = firstChild<CstNode>(normal, 'classBody');
  if (classBody) {
    for (const bodyDecl of (classBody.children.classBodyDeclaration ?? []) as CstNode[]) {
      const member = firstChild<CstNode>(bodyDecl, 'classMemberDeclaration');
      const field = member ? firstChild<CstNode>(member, 'fieldDeclaration') : undefined;
      if (!field) {
        continue;
      }
      let isStatic = false;
      let isFinal = false;
      for (const mod of (field.children.fieldModifier ?? []) as CstNode[]) {
        walkCst(mod, (n) => {
          if (isToken(n) && n.tokenType?.name === 'Static') {
            isStatic = true;
          }
          if (isToken(n) && n.tokenType?.name === 'Final') {
            isFinal = true;
          }
        });
      }
      if (!isStatic || !isFinal) {
        continue;
      }
      const unannType = firstChild<CstNode>(field, 'unannType');
      const varDecl = firstChild<CstNode>(field, 'variableDeclaratorList');
      if (varDecl) {
        collectFromVariableDeclarators(varDecl, unannType ?? undefined, source, out);
      }
    }
  }

  const ifaceBody = firstChild<CstNode>(normal, 'interfaceBody');
  if (ifaceBody) {
    for (const member of (ifaceBody.children.interfaceMemberDeclaration ?? []) as CstNode[]) {
      const constDecl = firstChild<CstNode>(member, 'constantDeclaration');
      if (constDecl) {
        const unannType = firstChild<CstNode>(constDecl, 'unannType');
        const varDecl = firstChild<CstNode>(constDecl, 'variableDeclaratorList');
        if (varDecl) {
          collectFromVariableDeclarators(varDecl, unannType ?? undefined, source, out);
        }
        continue;
      }
      const field = firstChild<CstNode>(member, 'fieldDeclaration');
      if (field) {
        const unannType = firstChild<CstNode>(field, 'unannType');
        const varDecl = firstChild<CstNode>(field, 'variableDeclaratorList');
        if (varDecl) {
          collectFromVariableDeclarators(varDecl, unannType ?? undefined, source, out);
        }
      }
    }
  }

  return out;
}

export function resolveRoleCodeMembers(
  rawCode: string | undefined,
  ownerSimpleName: string,
  constants: Map<string, string>,
): { code?: string; codeExpression?: string } {
  if (!rawCode) {
    return {};
  }
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return {};
  }

  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return { code: unquoteString(trimmed) };
  }

  const simpleConst = /^[A-Z_][A-Z0-9_]*$/;
  if (simpleConst.test(trimmed) && constants.has(trimmed)) {
    return { code: constants.get(trimmed), codeExpression: trimmed };
  }

  const qualified = trimmed.match(/^([\w.]+)\.([A-Z_][A-Z0-9_]*)$/);
  if (qualified) {
    const [, typePart, field] = qualified;
    const typeSimple = typePart.split('.').pop() ?? typePart;
    if (typeSimple === ownerSimpleName && constants.has(field)) {
      return { code: constants.get(field), codeExpression: trimmed };
    }
  }

  return { code: trimmed };
}