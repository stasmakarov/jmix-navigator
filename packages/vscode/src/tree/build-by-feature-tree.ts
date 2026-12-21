import type { ProjectScanResult, RoleFact, ViewFact } from '@jmix-navigator/core';

import { buildSpringProfilesSection } from '../spring-config/build-profiles-tree.js';
import type { BuildTreeModelOptions } from './build-tree-model.js';

import { buildFeatureBindings } from './feature-linking.js';
import { buildProjectIndexes } from './indexes.js';
import type { TreeModel, TreeNode } from './types.js';
import { pushChild, ROOT_ID, section } from './tree-helpers.js';
import {
  buildDiagnosticsSubtree,
  buildEntityAttributesRelations,
  buildEntityNode,
  buildEnumSubtree,
  buildLiquibaseSection,
  buildMenuSection,
  buildMessageEntryLeaves,
  logicalBundleIdForEntries,
  buildProjectPropertiesSubtree,
  buildProjectRootNode,
  buildRoleSubtree,
  buildViewSubtree,
  consistencyFindingNode,
} from './tree-subtrees.js';
import {
  buildAddOnsSection,
  beanNode,
  buildBuildScriptsSection,
  buildConfigurationSection,
  buildDeploymentSection,
  buildEndpointsSection,
  buildStylesSection,
} from './tree-studio-sections.js';

function roleById(result: ProjectScanResult): Map<string, RoleFact> {
  return new Map(result.roles.map((r) => [r.id, r]));
}

function viewById(result: ProjectScanResult): Map<string, ViewFact> {
  return new Map(result.views.map((v) => [v.id, v]));
}

export function buildByFeatureTree(
  result: ProjectScanResult,
  options: BuildTreeModelOptions = {},
): TreeModel {
  const childrenByParentId = new Map<string, TreeNode[]>();
  const roots: TreeNode[] = [];

  if (!result.jmix.isJmixProject) {
    roots.push({
      id: 'jmix:not-jmix',
      kind: 'message',
      label: 'Not a Jmix project (no io.jmix Gradle plugin detected)',
    });
    return { roots, childrenByParentId };
  }

  const indexes = buildProjectIndexes(result);
  const bindings = buildFeatureBindings(result, indexes);
  const idPrefix = result.projectProperties?.entityViewPrefix;
  const roles = roleById(result);
  const views = viewById(result);

  roots.push(buildProjectRootNode(result));
  buildProjectPropertiesSubtree(result, childrenByParentId);
  buildSpringProfilesSection(options.springConfigIndex, childrenByParentId, ROOT_ID);

  const featuresSection = section('section:features-by-entity', 'Features (by Entity)', 'type-hierarchy');
  featuresSection.description = String(result.entities.length);
  pushChild(childrenByParentId, ROOT_ID, featuresSection);

  const sortedEntities = [...result.entities].sort((a, b) => a.fqn.localeCompare(b.fqn));
  for (const entity of sortedEntities) {
    const entityNode = buildEntityNode(entity, indexes, idPrefix);
    pushChild(childrenByParentId, featuresSection.id, entityNode);

    buildEntityAttributesRelations(
      entity,
      indexes,
      childrenByParentId,
      entityNode.id,
      idPrefix,
      { includeViews: false, includeReposAndBeans: true },
    );

    const entityViewIds = bindings.viewsByEntityId.get(entity.id);
    if (entityViewIds && entityViewIds.size > 0) {
      const vSec = section(`feature:${entity.id}:views`, 'Views', 'browser');
      pushChild(childrenByParentId, entityNode.id, vSec);
      for (const vid of [...entityViewIds].sort()) {
        const view = views.get(vid);
        if (view) {
          buildViewSubtree(view, indexes, childrenByParentId, vSec.id, idPrefix, entity.id);
        }
      }
    }

    const entityRoleIds = bindings.rolesByEntityId.get(entity.id);
    if (entityRoleIds && entityRoleIds.size > 0) {
      const rSec = section(`feature:${entity.id}:roles`, 'Roles', 'shield');
      pushChild(childrenByParentId, entityNode.id, rSec);
      for (const rid of [...entityRoleIds].sort()) {
        const role = roles.get(rid);
        if (role) {
          buildRoleSubtree(role, result, childrenByParentId, rSec.id, idPrefix, entity.id);
        }
      }
    }

    const entityLbIds = bindings.liquibaseOpIdsByEntityId.get(entity.id);
    if (entityLbIds && entityLbIds.size > 0) {
      const lSec = section(`feature:${entity.id}:liquibase`, 'Liquibase', 'database');
      pushChild(childrenByParentId, entityNode.id, lSec);
      buildLiquibaseSection(result, childrenByParentId, lSec.id, entityLbIds, entity.id);
    }

    const msgIds = bindings.messageEntryIdsByEntityId.get(entity.id);
    if (msgIds && msgIds.size > 0) {
      const mSec = section(`feature:${entity.id}:messages`, 'Messages', 'comment');
      mSec.contextValue = 'jmixMessagesSection';
      mSec.logicalBundleId = logicalBundleIdForEntries(result, msgIds);
      mSec.description = String(msgIds.size);
      pushChild(childrenByParentId, entityNode.id, mSec);
      buildMessageEntryLeaves(result, childrenByParentId, mSec.id, msgIds);
    }

    const menuIds = bindings.menuItemIdsByEntityId.get(entity.id);
    if (menuIds && menuIds.size > 0) {
      const menuSec = section(`feature:${entity.id}:menu`, 'Menu', 'list-tree');
      pushChild(childrenByParentId, entityNode.id, menuSec);
      buildMenuSection(result, childrenByParentId, menuSec.id, menuIds, idPrefix, entity.id);
    }

    const diagIds = bindings.diagnosticsByEntityId.get(entity.id);
    if (diagIds && diagIds.size > 0) {
      const dSec = section(`feature:${entity.id}:diagnostics`, 'Diagnostics', 'warning');
      pushChild(childrenByParentId, entityNode.id, dSec);
      buildDiagnosticsSubtree(result, childrenByParentId, dSec.id, {
        consistencyOnlyEntityId: entity.id,
        includeScanIssues: false,
        consistencyFindingFilter: diagIds,
      });
    }
  }

  const sharedSection = section('section:shared-unbound', 'Shared / Unbound', 'folder-library');
  pushChild(childrenByParentId, ROOT_ID, sharedSection);

  buildBuildScriptsSection(result, childrenByParentId, sharedSection.id);
  buildConfigurationSection(result, childrenByParentId, sharedSection.id);
  buildAddOnsSection(result, childrenByParentId, sharedSection.id);
  buildStylesSection(result, childrenByParentId, sharedSection.id);
  buildEndpointsSection(result, childrenByParentId, sharedSection.id);
  buildDeploymentSection(result, childrenByParentId, sharedSection.id);

  const unlinkedBeans = result.beans.filter((b) => b.referencedEntityIds.length === 0);
  if (unlinkedBeans.length > 0) {
    const bSec = section('shared:beans', 'Beans', 'symbol-class');
    bSec.description = String(unlinkedBeans.length);
    pushChild(childrenByParentId, sharedSection.id, bSec);
    for (const bean of unlinkedBeans.sort((a, b) => a.name.localeCompare(b.name))) {
      pushChild(childrenByParentId, bSec.id, beanNode(bean, indexes));
    }
  }

  if (bindings.sharedViewIds.size > 0) {
    const vSec = section('shared:views', 'Views', 'browser');
    vSec.description = String(bindings.sharedViewIds.size);
    pushChild(childrenByParentId, sharedSection.id, vSec);
    for (const vid of [...bindings.sharedViewIds].sort()) {
      const view = views.get(vid);
      if (view) {
        buildViewSubtree(view, indexes, childrenByParentId, vSec.id, idPrefix, 'shared');
      }
    }
  }

  if (result.enums.length > 0) {
    const eSec = section('shared:enums', 'Enums', 'symbol-enum');
    eSec.description = String(result.enums.length);
    pushChild(childrenByParentId, sharedSection.id, eSec);
    for (const en of [...result.enums].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
      buildEnumSubtree(en, result, indexes, childrenByParentId, eSec.id);
    }
  }

  if (bindings.sharedRoleIds.size > 0) {
    const rSec = section('shared:roles', 'Roles', 'shield');
    rSec.description = String(bindings.sharedRoleIds.size);
    pushChild(childrenByParentId, sharedSection.id, rSec);
    for (const rid of [...bindings.sharedRoleIds].sort()) {
      const role = roles.get(rid);
      if (role) {
        buildRoleSubtree(role, result, childrenByParentId, rSec.id, idPrefix, 'shared');
      }
    }
  }

  if (bindings.sharedLiquibaseOpIds.size > 0) {
    const lSec = section('shared:liquibase', 'Liquibase', 'database');
    pushChild(childrenByParentId, sharedSection.id, lSec);
    buildLiquibaseSection(
      result,
      childrenByParentId,
      lSec.id,
      bindings.sharedLiquibaseOpIds,
      'shared',
    );
  }

  if (bindings.sharedMessageEntryIds.size > 0) {
    const mSec = section('shared:messages', 'Messages', 'comment');
    mSec.contextValue = 'jmixMessagesSection';
    mSec.logicalBundleId = logicalBundleIdForEntries(result, bindings.sharedMessageEntryIds);
    mSec.description = String(bindings.sharedMessageEntryIds.size);
    pushChild(childrenByParentId, sharedSection.id, mSec);
    buildMessageEntryLeaves(result, childrenByParentId, mSec.id, bindings.sharedMessageEntryIds);
  }

  if (bindings.sharedMenuItemIds.size > 0) {
    const menuSec = section('shared:menu', 'Menu', 'list-tree');
    pushChild(childrenByParentId, sharedSection.id, menuSec);
    buildMenuSection(
      result,
      childrenByParentId,
      menuSec.id,
      bindings.sharedMenuItemIds,
      idPrefix,
      'shared',
    );
  }

  const hasGlobalDiagnostics =
    bindings.sharedDiagnosticIds.size > 0 ||
    result.gaps.length > 0 ||
    result.unresolved.length > 0 ||
    result.conflicts.length > 0;

  if (hasGlobalDiagnostics) {
    const dSec = section('shared:diagnostics', 'Diagnostics', 'warning');
    pushChild(childrenByParentId, sharedSection.id, dSec);

    const sharedFindings = result.diagnostics.filter((d) =>
      bindings.sharedDiagnosticIds.has(d.id),
    );
    if (sharedFindings.length > 0) {
      const cSec = section('shared:diag:consistency', 'Consistency', 'checklist');
      pushChild(childrenByParentId, dSec.id, cSec);
      for (const f of sharedFindings) {
        pushChild(childrenByParentId, cSec.id, consistencyFindingNode(f));
      }
    }

    buildDiagnosticsSubtree(result, childrenByParentId, dSec.id, {
      includeScanIssues: true,
      consistencyFindingFilter: new Set(),
    });
  }

  return { roots, childrenByParentId };
}