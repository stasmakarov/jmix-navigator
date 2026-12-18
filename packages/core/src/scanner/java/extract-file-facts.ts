import type { EnumDeclarationCstNode } from 'java-parser';

import type {
  AttributeFact,
  BeanFact,
  DataRepositoryFact,
  EndpointFact,
  EntityFact,
  EnumFact,
  EnumValueFact,
  FragmentFact,
  ProjectFileFact,
  RelationFact,
  RoleEntityAttributePolicyFact,
  RoleEntityPolicyFact,
  RoleFact,
  RoleJpqlRowLevelPolicyFact,
  RoleMenuPolicyFact,
  RolePredicateRowLevelPolicyFact,
  RoleSpecificPolicyFact,
  RoleViewPolicyFact,
  ScanGap,
  ViewFact,
} from '../../model/index.js';
import { findNodesByName } from './cst-helpers.js';
import { extractEntityFromClassDeclaration } from './extract-entity.js';
import { extractEnumClassFacts } from './extract-enum.js';
import { extractRolesFromCompilationUnit } from './extract-role.js';
import { extractInfrastructureFromCompilationUnit } from './extract-infrastructure.js';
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
  roles: RoleFact[];
  roleEntityPolicies: RoleEntityPolicyFact[];
  roleEntityAttributePolicies: RoleEntityAttributePolicyFact[];
  roleViewPolicies: RoleViewPolicyFact[];
  roleMenuPolicies: RoleMenuPolicyFact[];
  roleSpecificPolicies: RoleSpecificPolicyFact[];
  roleJpqlPolicies: RoleJpqlRowLevelPolicyFact[];
  rolePredicatePolicies: RolePredicateRowLevelPolicyFact[];
  dataRepositories: DataRepositoryFact[];
  fragments: FragmentFact[];
  beans: BeanFact[];
  endpoints: EndpointFact[];
  configurationFiles: ProjectFileFact[];
  gaps: ScanGap[];
}

export function extractJavaFileFacts(
  source: string,
  repoRelativePath: string,
  moduleId: string,
  moduleDirectory = '.',
  discoveredViewXml: ReadonlySet<string> = new Set(),
  discoveredXmlResources: ReadonlySet<string> = new Set(),
): JavaFileFacts {
  const empty: JavaFileFacts = {
    entities: [],
    attributes: [],
    relations: [],
    enums: [],
    enumValues: [],
    views: [],
    roles: [],
    roleEntityPolicies: [],
    roleEntityAttributePolicies: [],
    roleViewPolicies: [],
    roleMenuPolicies: [],
    roleSpecificPolicies: [],
    roleJpqlPolicies: [],
    rolePredicatePolicies: [],
    dataRepositories: [],
    fragments: [],
    beans: [],
    endpoints: [],
    configurationFiles: [],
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

  const roleFacts = extractRolesFromCompilationUnit(
    parsed.cst,
    source,
    ctx,
    moduleId,
    repoRelativePath,
  );
  empty.roles.push(...roleFacts.roles);
  empty.roleEntityPolicies.push(...roleFacts.roleEntityPolicies);
  empty.roleEntityAttributePolicies.push(...roleFacts.roleEntityAttributePolicies);
  empty.roleViewPolicies.push(...roleFacts.roleViewPolicies);
  empty.roleMenuPolicies.push(...roleFacts.roleMenuPolicies);
  empty.roleSpecificPolicies.push(...roleFacts.roleSpecificPolicies);
  empty.roleJpqlPolicies.push(...roleFacts.roleJpqlPolicies);
  empty.rolePredicatePolicies.push(...roleFacts.rolePredicatePolicies);
  empty.gaps.push(...roleFacts.gaps);

  const infra = extractInfrastructureFromCompilationUnit(
    parsed.cst,
    source,
    ctx,
    moduleId,
    moduleDirectory,
    repoRelativePath,
    new Set(discoveredViewXml),
    new Set(discoveredXmlResources),
  );
  empty.dataRepositories.push(...infra.dataRepositories);
  empty.fragments.push(...infra.fragments);
  empty.beans.push(...infra.beans);
  empty.endpoints.push(...infra.endpoints);
  empty.configurationFiles.push(...infra.configurationFiles);
  empty.gaps.push(...infra.gaps);

  return empty;
}