import type { EnumDeclarationCstNode } from 'java-parser';

import type {
  AttributeFact,
  EntityFact,
  EnumFact,
  EnumValueFact,
  RelationFact,
  ScanGap,
} from '../../model/index.js';
import { findNodesByName } from './cst-helpers.js';
import { extractEntityFromClassDeclaration } from './extract-entity.js';
import { extractEnumClassFacts } from './extract-enum.js';
import { buildCompilationUnitContext } from './imports.js';
import { parseJavaSource } from './parse-java-file.js';

export interface JavaFileFacts {
  entities: EntityFact[];
  attributes: AttributeFact[];
  relations: RelationFact[];
  enums: EnumFact[];
  enumValues: EnumValueFact[];
  gaps: ScanGap[];
}

export function extractJavaFileFacts(
  source: string,
  repoRelativePath: string,
  moduleId: string,
): JavaFileFacts {
  const empty: JavaFileFacts = {
    entities: [],
    attributes: [],
    relations: [],
    enums: [],
    enumValues: [],
    gaps: [],
  };

  const parsed = parseJavaSource(source, repoRelativePath);
  if (!parsed.ok) {
    return { ...empty, gaps: parsed.gaps };
  }

  const ctx = buildCompilationUnitContext(parsed.cst);
  const classDecls = findNodesByName(parsed.cst, 'classDeclaration');

  for (const classDecl of classDecls) {
    const enumPart = classDecl.children.enumDeclaration?.[0] as
      | EnumDeclarationCstNode
      | undefined;
    if (enumPart) {
      const extracted = extractEnumClassFacts(
        enumPart,
        source,
        ctx,
        moduleId,
        repoRelativePath,
      );
      if (extracted) {
        empty.enums.push(...extracted.enums);
        empty.enumValues.push(...extracted.enumValues);
      }
      continue;
    }

    const entityFacts = extractEntityFromClassDeclaration(
      classDecl,
      source,
      ctx,
      moduleId,
      repoRelativePath,
    );
    if (entityFacts) {
      empty.entities.push(...entityFacts.entities);
      empty.attributes.push(...entityFacts.attributes);
      empty.relations.push(...entityFacts.relations);
    }
  }

  return empty;
}