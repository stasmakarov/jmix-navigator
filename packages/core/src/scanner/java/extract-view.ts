import type { CstNode } from 'java-parser';

import type { ScanGap, ViewFact } from '../../model/index.js';
import { viewNodeId } from '../../model/index.js';
import {
  collectAnnotations,
  hasAnnotation,
  type ParsedAnnotation,
} from './annotations.js';
import {
  childTokens,
  firstChild,
  provenanceFromNode,
  sliceSource,
} from './cst-helpers.js';
import type { JavaCompilationUnitContext } from './imports.js';
import { resolveJavaTypeName } from './imports.js';
import { extractBalancedGenerics } from './view-generics.js';

const STANDARD_LIST_DETAIL = new Set(['StandardListView', 'StandardDetailView', 'StandardReadView']);

export function extractViewFromClassDeclaration(
  classDecl: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  javaFile: string,
): { view: ViewFact | null; gaps: ScanGap[] } {
  const gaps: ScanGap[] = [];
  const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
  if (!normal) {
    return { view: null, gaps };
  }

  const classAnnotations = collectAnnotations(
    (classDecl.children.classModifier ?? []) as CstNode[],
    source,
  );
  const viewControllerAnn = hasAnnotation(classAnnotations, 'ViewController');
  if (!viewControllerAnn) {
    return { view: null, gaps };
  }

  const typeId = firstChild<CstNode>(normal, 'typeIdentifier');
  const className = childTokens(typeId, 'Identifier')[0]?.image;
  if (!className) {
    return { view: null, gaps };
  }

  const fqn =
    ctx.packageName.length > 0 ? `${ctx.packageName}.${className}` : className;
  const idTok = childTokens(typeId, 'Identifier')[0];
  const classProvenance = idTok
    ? provenanceFromNode(idTok, javaFile)
    : provenanceFromNode(classDecl, javaFile);

  let viewId =
    viewControllerAnn.members.get('id') ??
    viewControllerAnn.members.get('value') ??
    '';
  viewId = viewId.trim();

  const viewIdProvenance = provenanceFromNode(viewControllerAnn.node, javaFile);

  if (!viewId) {
    gaps.push({
      kind: 'unsupported-construct',
      message: `@ViewController without view id on ${fqn}`,
      path: javaFile,
      provenance: viewIdProvenance,
    });
  }

  const descriptorAnn = hasAnnotation(classAnnotations, 'ViewDescriptor');
  const descriptorPath =
    descriptorAnn?.members.get('value') ??
    descriptorAnn?.members.get('path') ??
    descriptorAnn?.members.get('id');

  const routeAnn = hasAnnotation(classAnnotations, 'Route');
  const route = routeAnn?.members.get('value');
  const routeLayoutRaw =
    routeAnn?.classLiteralMembers.get('layout') ??
    routeAnn?.members.get('layout');
  let routeLayoutFqn: string | undefined;
  if (routeLayoutRaw) {
    const cleaned = routeLayoutRaw.replace(/\.class$/, '').trim();
    routeLayoutFqn = resolveJavaTypeName(cleaned, ctx);
  }

  const entityHintFqn = resolveEntityHintFqn(classAnnotations, normal, source, ctx);

  const lookupAnn = hasAnnotation(classAnnotations, 'LookupComponent');
  const lookupComponentId = lookupAnn?.members.get('value')?.replace(/^"|"$/g, '').trim();
  const standardViewKind = resolveStandardViewKind(normal, source);

  const logicalViewId = viewId || `controller:${fqn}`;
  const fact: ViewFact = {
    id: viewId ? viewNodeId(viewId) : `view:${logicalViewId}`,
    moduleId,
    viewId: logicalViewId,
    controllerFqn: fqn,
    controllerClassName: className,
    descriptorPath,
    route: route?.trim() || undefined,
    routeLayoutFqn,
    entityHintFqn,
    controllerFile: javaFile,
    provenance: viewId ? viewIdProvenance : classProvenance,
    lookupComponentId: lookupComponentId || undefined,
    standardViewKind,
  };

  return { view: fact, gaps };
}

function resolveStandardViewKind(
  normal: CstNode,
  source: string,
): 'list' | 'detail' | 'read' | undefined {
  const extendsClause = firstChild<CstNode>(normal, 'classExtends');
  if (!extendsClause) {
    return undefined;
  }
  const classType = firstChild<CstNode>(extendsClause, 'classType');
  if (!classType) {
    return undefined;
  }
  const extendsText = sliceSource(classType, source).replace(/\s+/g, ' ').trim();
  const angle = extendsText.indexOf('<');
  const baseSimple = (angle >= 0 ? extendsText.slice(0, angle) : extendsText).split('.').pop()?.trim();
  if (baseSimple === 'StandardListView') {
    return 'list';
  }
  if (baseSimple === 'StandardDetailView') {
    return 'detail';
  }
  if (baseSimple === 'StandardReadView') {
    return 'read';
  }
  return undefined;
}

function resolveEntityHintFqn(
  classAnnotations: ParsedAnnotation[],
  normal: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
): string | undefined {
  for (const name of ['PrimaryListView', 'PrimaryDetailView', 'PrimaryReadView']) {
    const ann = hasAnnotation(classAnnotations, name);
    const raw =
      ann?.classLiteralMembers.get('value') ?? ann?.classLiteralMembers.values().next().value;
    if (raw) {
      return resolveJavaTypeName(raw.replace(/\.class$/, '').trim(), ctx);
    }
  }

  const edited = hasAnnotation(classAnnotations, 'EditedEntityContainer');
  const editedRaw = edited?.classLiteralMembers.values().next().value;
  if (editedRaw) {
    return resolveJavaTypeName(editedRaw.replace(/\.class$/, '').trim(), ctx);
  }

  const extendsClause = firstChild<CstNode>(normal, 'classExtends');
  if (extendsClause) {
    const classType = firstChild<CstNode>(extendsClause, 'classType');
    if (classType) {
      const extendsText = sliceSource(classType, source).replace(/\s+/g, ' ').trim();
      const angle = extendsText.indexOf('<');
      const baseSimple = (angle >= 0 ? extendsText.slice(0, angle) : extendsText)
        .split('.')
        .pop()
        ?.trim();
      if (baseSimple && STANDARD_LIST_DETAIL.has(baseSimple)) {
        const inner =
          angle >= 0 ? extractBalancedGenerics(extendsText, angle) : undefined;
        const typeArg = inner?.trim().split(/[,\s]/)[0]?.trim();
        if (typeArg) {
          return resolveJavaTypeName(typeArg, ctx);
        }
      }
    }
  }

  return undefined;
}