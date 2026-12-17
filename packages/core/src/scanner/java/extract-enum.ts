import type { CstNode, EnumDeclarationCstNode } from 'java-parser';

import type { EnumFact, EnumValueFact, Provenance } from '../../model/index.js';
import { enumNodeId } from '../../model/index.js';
import { childTokens, firstChild, isToken, provenanceFromNode, walkCst } from './cst-helpers.js';
import {
  genericTypeArgumentFromInterface,
  interfaceTypeText,
  isEnumClassInterface,
} from './java-types.js';
import type { JavaCompilationUnitContext } from './imports.js';
import { resolveJavaTypeName } from './imports.js';

export interface ExtractedEnumFacts {
  enums: EnumFact[];
  enumValues: EnumValueFact[];
}

export function extractEnumClassFacts(
  enumDecl: EnumDeclarationCstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  javaFile: string,
): ExtractedEnumFacts | null {
  const enumClass = extractEnumClassInfo(enumDecl, source);
  if (!enumClass) {
    return null;
  }

  const simpleName = childTokens(firstChild(enumDecl, 'typeIdentifier')!, 'Identifier')[0]?.image;
  if (!simpleName) {
    return null;
  }
  const fqn =
    ctx.packageName.length > 0
      ? `${ctx.packageName}.${simpleName}`
      : simpleName;
  const enumId = enumNodeId(fqn);
  const idTok = childTokens(firstChild(enumDecl, 'typeIdentifier')!, 'Identifier')[0];
  const provenance: Provenance = idTok
    ? provenanceFromNode(idTok, javaFile)
    : provenanceFromNode(enumDecl, javaFile);

  const idTypeResolved = enumClass.idType
    ? resolveJavaTypeName(enumClass.idType, ctx)
    : undefined;

  const enumFact: EnumFact = {
    id: enumId,
    moduleId,
    fqn,
    idType: idTypeResolved,
    javaFile,
    provenance,
  };

  const enumValues: EnumValueFact[] = [];
  const body = firstChild<CstNode>(enumDecl, 'enumBody');
  const constantList = body ? firstChild<CstNode>(body, 'enumConstantList') : undefined;
  const constants = (constantList?.children.enumConstant ?? []) as CstNode[];
  for (const constant of constants) {
    const nameTok = childTokens(constant, 'Identifier')[0];
    if (!nameTok) {
      continue;
    }
    let persistedId: string | number | undefined;
    const args = firstChild<CstNode>(constant, 'argumentList');
    if (args) {
      const exprs = (args.children.expression ?? []) as CstNode[];
      if (exprs[0]) {
        persistedId = literalFromExpression(exprs[0]);
      }
    }
    enumValues.push({
      id: `enum-value:${fqn}.${nameTok.image}`,
      enumId,
      enumFqn: fqn,
      name: nameTok.image,
      persistedId,
      provenance: provenanceFromNode(nameTok, javaFile),
    });
  }

  return { enums: [enumFact], enumValues };
}

function extractEnumClassInfo(
  enumDecl: EnumDeclarationCstNode,
  source: string,
): { idType?: string } | null {
  const implementsClause = firstChild<CstNode>(enumDecl, 'classImplements');
  if (!implementsClause) {
    return null;
  }
  const list = firstChild<CstNode>(implementsClause, 'interfaceTypeList');
  if (!list) {
    return null;
  }
  for (const iface of (list.children.interfaceType ?? []) as CstNode[]) {
    const text = interfaceTypeText(iface, source);
    const { rawName, idType } = genericTypeArgumentFromInterface(text);
    if (isEnumClassInterface(rawName)) {
      return { idType };
    }
  }
  return null;
}

function literalFromExpression(expr: CstNode): string | number | undefined {
  let found: string | number | undefined;
  walkCst(expr, (node) => {
    if (found !== undefined || !isToken(node)) {
      return;
    }
    const kind = node.tokenType?.name;
    if (kind === 'StringLiteral') {
      found = unquote(node.image);
      return;
    }
    if (kind === 'IntegerLiteral' || kind === 'DecimalLiteral') {
      const n = Number.parseInt(node.image.replace(/[_lL]/g, ''), 10);
      if (!Number.isNaN(n)) {
        found = n;
      }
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
