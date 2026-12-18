import {
  buildProfileMeta,
  collectProfileListValue,
  evaluateProfileExpression,
  orderDocumentsByPrecedence,
  type SpringConfigIndex,
  type SpringConfigModuleIndex,
} from '@jmix-navigator/core';

import type { TreeNode } from '../tree/types.js';
import { loc, noneChild, pushChild, section } from '../tree/tree-helpers.js';

const PROFILES_SECTION_ID = 'section:spring-profiles';

export function profilesSectionId(): string {
  return PROFILES_SECTION_ID;
}

function isProfileSpecificDocument(doc: {
  filenameProfile?: string;
  onProfile?: string;
}): boolean {
  return Boolean(doc.filenameProfile || doc.onProfile);
}

export function buildSpringProfilesSection(
  index: SpringConfigIndex | undefined,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): TreeNode | undefined {
  if (!index || index.modules.every((m) => m.profiles.length === 0 && m.documents.length === 0)) {
    return undefined;
  }

  const profilesSection = section(PROFILES_SECTION_ID, 'Spring Profiles', 'layers');
  pushChild(childrenByParentId, parentId, profilesSection);

  const modulesWithData = index.modules.filter(
    (m) => m.profiles.length > 0 || m.beans.length > 0 || m.documents.length > 0,
  );

  if (modulesWithData.length === 0) {
    pushChild(childrenByParentId, profilesSection.id, noneChild(profilesSection.id, 'empty'));
    return profilesSection;
  }

  for (const mod of modulesWithData.sort((a, b) => a.moduleName.localeCompare(b.moduleName))) {
    buildModuleProfilesSubtree(mod, childrenByParentId, profilesSection.id);
  }

  return profilesSection;
}

function buildModuleProfilesSubtree(
  mod: SpringConfigModuleIndex,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const moduleNodeId = `profiles:module:${mod.moduleId}`;
  const moduleNode = section(moduleNodeId, mod.moduleName, 'package');
  moduleNode.description = String(mod.profiles.length);
  moduleNode.contextValue = 'jmixProfilesModule';
  pushChild(childrenByParentId, parentId, moduleNode);

  const meta = buildProfileMeta(
    orderDocumentsByPrecedence(mod.documents, [], () => false).filter((d) => !d.ignored),
  );

  const profileNames = new Set<string>();
  for (const p of mod.profiles) {
    profileNames.add(p.name);
  }
  for (const g of meta.groups.keys()) {
    profileNames.add(g);
  }

  const sortedNames = [...profileNames].sort((a, b) => a.localeCompare(b));
  if (sortedNames.length === 0) {
    pushChild(childrenByParentId, moduleNodeId, noneChild(moduleNodeId, 'profiles'));
    return;
  }

  for (const name of sortedNames) {
    buildProfileNode(mod, name, meta, childrenByParentId, moduleNodeId);
  }
}

function buildProfileNode(
  mod: SpringConfigModuleIndex,
  profileName: string,
  meta: ReturnType<typeof buildProfileMeta>,
  childrenByParentId: Map<string, TreeNode[]>,
  moduleNodeId: string,
): void {
  const isExpression = /[!&|()]/.test(profileName);
  const profileId = `profiles:${mod.moduleId}:${encodeURIComponent(profileName)}`;
  const profileNode = section(profileId, profileName, isExpression ? 'symbol-boolean' : 'tag');
  if (isExpression) {
    profileNode.tooltip = 'Profile expression (not a simple profile name)';
  }
  profileNode.contextValue = 'jmixProfile';
  pushChild(childrenByParentId, moduleNodeId, profileNode);

  const groupMembers = meta.groups.get(profileName);
  if (groupMembers && groupMembers.length > 0) {
    const groupSection = section(`${profileId}:group`, 'Group members', 'list-ordered');
    pushChild(childrenByParentId, profileId, groupSection);
    for (const member of groupMembers) {
      const memberNode: TreeNode = {
        id: `${profileId}:group:${member}`,
        kind: 'property',
        label: member,
        iconId: 'circle-small',
      };
      pushChild(childrenByParentId, groupSection.id, memberNode);
    }
  }

  const decl = mod.profiles.find((p) => p.name === profileName);
  if (decl && decl.declarations.length > 0) {
    const declSection = section(`${profileId}:declarations`, 'Declarations', 'references');
    pushChild(childrenByParentId, profileId, declSection);
    for (let i = 0; i < decl.declarations.length; i += 1) {
      const d = decl.declarations[i]!;
      const node: TreeNode = {
        id: `${profileId}:decl:${i}`,
        kind: 'sourceFile',
        label: d.file.split('/').pop() ?? d.file,
        description: `line ${d.line}`,
        location: loc(d.file, d.line),
        tooltip: d.file,
      };
      pushChild(childrenByParentId, declSection.id, node);
    }
  }

  const docsSection = section(`${profileId}:documents`, 'Config documents', 'file');
  pushChild(childrenByParentId, profileId, docsSection);
  const docsForProfile = mod.documents.filter((doc) => {
    if (doc.filenameProfile === profileName) {
      return true;
    }
    if (doc.onProfile) {
      const result = evaluateProfileExpression(doc.onProfile, new Set([profileName]));
      return result === 'true';
    }
    return false;
  });
  if (docsForProfile.length === 0) {
    pushChild(childrenByParentId, docsSection.id, noneChild(docsSection.id, 'docs'));
  } else {
    for (const doc of docsForProfile) {
      const suffix =
        doc.filenameProfile != null
          ? doc.uri.split('/').pop() ?? doc.uri
          : `${doc.uri}#${doc.ordinal}`;
      const label = doc.ignored ? `${suffix} (cursorignored)` : suffix;
      const firstProp = doc.properties[0];
      const node: TreeNode = {
        id: `${profileId}:doc:${doc.uri}:${doc.ordinal}`,
        kind: 'sourceFile',
        label,
        description: doc.ignored ? 'excluded from export' : doc.location,
        location: loc(doc.uri, firstProp?.source.line ?? 1),
        tooltip: doc.ignored
          ? `${doc.uri} — matched .cursorignore (static preview may be partial)`
          : doc.uri,
      };
      pushChild(childrenByParentId, docsSection.id, node);
    }
  }

  const beans = mod.beans.filter((b) =>
    b.profileExpressions.some((expr) => {
      const r = evaluateProfileExpression(expr, new Set([profileName]));
      return r === 'true';
    }),
  );
  const beansSection = section(`${profileId}:beans`, '@Profile beans', 'symbol-class');
  beansSection.description = String(beans.length);
  pushChild(childrenByParentId, profileId, beansSection);
  if (beans.length === 0) {
    pushChild(childrenByParentId, beansSection.id, noneChild(beansSection.id, 'beans'));
  } else {
    for (const bean of beans) {
      const label = bean.methodName ? `${bean.fqn}#${bean.methodName}` : bean.fqn;
      const node: TreeNode = {
        id: `${profileId}:bean:${bean.fqn}:${bean.methodName ?? ''}`,
        kind: 'bean',
        label,
        description: bean.profileExpressions.join(', '),
        location: loc(bean.provenance.file, bean.provenance.line),
        tooltip: bean.profileExpressions.join(' | '),
      };
      pushChild(childrenByParentId, beansSection.id, node);
    }
  }

  const overridesFromProfileDocs = mod.documents.flatMap((doc) => {
    if (doc.ignored) {
      return [];
    }
    const applies =
      doc.filenameProfile === profileName ||
      (doc.onProfile &&
        evaluateProfileExpression(doc.onProfile, new Set([profileName])) === 'true');
    if (!applies) {
      return [];
    }
    return doc.properties
      .filter((p) => !p.key.startsWith('spring.profiles.'))
      .map((p) => ({
        doc,
        prop: p,
      }));
  });

  if (overridesFromProfileDocs.length > 0) {
    const ovSection = section(`${profileId}:overrides`, 'Overrides', 'diff');
    ovSection.description = String(overridesFromProfileDocs.length);
    pushChild(childrenByParentId, profileId, ovSection);
    const seen = new Set<string>();
    for (const { prop } of overridesFromProfileDocs.sort((a, b) =>
      a.prop.key.localeCompare(b.prop.key),
    )) {
      if (seen.has(prop.key)) {
        continue;
      }
      seen.add(prop.key);
      const node: TreeNode = {
        id: `${profileId}:ov:${prop.key}`,
        kind: 'property',
        label: prop.key,
        description: prop.rawValue.length > 40 ? `${prop.rawValue.slice(0, 37)}…` : prop.rawValue,
        location: loc(prop.source.file, prop.source.line),
      };
      pushChild(childrenByParentId, ovSection.id, node);
    }
  }
}

/** Collect `spring.profiles.group.*` members for tests / picker hints. */
export function profileGroupMembers(
  mod: SpringConfigModuleIndex,
  groupName: string,
): string[] {
  const meta = buildProfileMeta(
    orderDocumentsByPrecedence(mod.documents, [], () => false).filter((d) => !d.ignored),
  );
  const fromProps = meta.groups.get(groupName);
  if (fromProps) {
    return [...fromProps];
  }
  for (const doc of mod.documents) {
    if (doc.ignored || isProfileSpecificDocument(doc)) {
      continue;
    }
    for (const prop of doc.properties) {
      if (prop.key === `spring.profiles.group.${groupName}`) {
        return collectProfileListValue(prop.rawValue);
      }
    }
  }
  return [];
}