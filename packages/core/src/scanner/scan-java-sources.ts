import path from 'node:path';

import type { GradleModuleInfo } from '../model/index.js';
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
} from '../model/index.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { extractJavaFileFacts } from './java/extract-file-facts.js';

export interface JavaScanAccum {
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

export async function scanJavaSources(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<JavaScanAccum> {
  const accum: JavaScanAccum = {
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

  const discoveredViewXml = new Set<string>();
  const discoveredXml = new Set<string>();
  for (const mod of modules) {
    for (const p of mod.discoveredFiles.viewXmlFiles) {
      discoveredViewXml.add(p);
    }
    for (const p of mod.discoveredFiles.xmlResources) {
      discoveredXml.add(p);
    }
  }

  for (const mod of modules) {
    for (const javaRel of mod.discoveredFiles.javaFiles) {
      const abs = path.join(workspaceRoot, javaRel);
      const text = await readTextFileOrNull(abs);
      if (text === null) {
        accum.gaps.push({
          kind: 'unreadable-file',
          message: 'Could not read Java source file',
          path: javaRel,
        });
        continue;
      }

      const facts = extractJavaFileFacts(
        text,
        javaRel,
        mod.id,
        mod.directory,
        discoveredViewXml,
        discoveredXml,
      );
      accum.gaps.push(...facts.gaps);
      accum.entities.push(...facts.entities);
      accum.attributes.push(...facts.attributes);
      accum.relations.push(...facts.relations);
      accum.enums.push(...facts.enums);
      accum.enumValues.push(...facts.enumValues);
      accum.views.push(...facts.views);
      accum.roles.push(...facts.roles);
      accum.roleEntityPolicies.push(...facts.roleEntityPolicies);
      accum.roleEntityAttributePolicies.push(...facts.roleEntityAttributePolicies);
      accum.roleViewPolicies.push(...facts.roleViewPolicies);
      accum.roleMenuPolicies.push(...facts.roleMenuPolicies);
      accum.roleSpecificPolicies.push(...facts.roleSpecificPolicies);
      accum.roleJpqlPolicies.push(...facts.roleJpqlPolicies);
      accum.rolePredicatePolicies.push(...facts.rolePredicatePolicies);
      accum.dataRepositories.push(...facts.dataRepositories);
      accum.fragments.push(...facts.fragments);
      accum.beans.push(...facts.beans);
      accum.endpoints.push(...facts.endpoints);
      accum.configurationFiles.push(...facts.configurationFiles);
    }
  }

  const sortById = <T extends { id: string }>(arr: T[]) =>
    arr.sort((a, b) => a.id.localeCompare(b.id));
  sortById(accum.dataRepositories);
  sortById(accum.fragments);
  sortById(accum.beans);
  sortById(accum.endpoints);
  sortById(accum.roles);
  sortById(accum.roleEntityPolicies);
  sortById(accum.roleEntityAttributePolicies);
  sortById(accum.roleViewPolicies);
  sortById(accum.roleMenuPolicies);
  sortById(accum.roleSpecificPolicies);
  sortById(accum.roleJpqlPolicies);
  sortById(accum.rolePredicatePolicies);

  return accum;
}