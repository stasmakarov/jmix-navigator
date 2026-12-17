import type { EnumDeclarationCstNode } from 'java-parser';

import type {
  AttributeFact,
  EntityFact,
  EnumFact,
  EnumValueFact,
  RelationFact,
  ScanGap,
  ViewFact,
} from '../../model/index.js';
import { findNodesByName } from './cst-helpers.js';
import { extractEntityFromClassDeclaration } from './extract-entity.js';
import { extractEnumClassFacts } from './extract-enum.js';
import { extractViewFromClassDeclaration } from './extract-view.js';
import { buildCompilationUnitContext } from './imports.js';
import { parseJavaSource } from './parse-java-file.js';

export interface JavaFileFacts {
  entities: EntityFact[];
  attributes: AttributeFact[];
  relations: RelationFact[];
  enums: EnumFact[];
  enumValues: EnumValueFact[];
  views: ViewFact[];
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
    views: [],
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
      continue;
    }

    const viewPart = extractViewFromClassDeclaration(
      classDecl,
      source,
      ctx,
      moduleId,
      repoRelativePath,
    );
    if (viewPart.view) {
      empty.views.push(viewPart.view);
    }
    empty.gaps.push(...viewPart.gaps);
  }

  return empty;
}