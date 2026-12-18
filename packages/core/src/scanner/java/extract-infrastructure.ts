import type { CstNode } from 'java-parser';

import type {
  BeanFact,
  BeanStereotype,
  DataRepositoryFact,
  EndpointFact,
  EndpointRouteFact,
  FragmentFact,
  EntityFact,
  ProjectFileFact,
  ScanGap,
} from '../../model/index.js';
import {
  beanNodeId,
  dataRepositoryNodeId,
  endpointNodeId,
  fragmentNodeId,
  projectFileNodeId,
} from '../../model/index.js';
import { annotationMemberStrings } from './annotation-values.js';
import { collectAnnotations, hasAnnotation, type ParsedAnnotation } from './annotations.js';
import {
  childTokens,
  findNodesByName,
  firstChild,
  provenanceFromNode,
  sliceSource,
} from './cst-helpers.js';
import type { JavaCompilationUnitContext } from './imports.js';
import { resolveJavaTypeName } from './imports.js';
import { typeTextFromUnannType } from './java-types.js';
import { packageFromJavaFile } from '../view/descriptor-path.js';
import {
  pickExistingDescriptorPath,
  resolveDescriptorCandidates,
} from '../view/descriptor-path.js';

const STEREOTYPE_ANNOTATIONS: { simple: string; stereotype: BeanStereotype }[] = [
  { simple: 'Service', stereotype: 'service' },
  { simple: 'Component', stereotype: 'component' },
  { simple: 'Repository', stereotype: 'repository' },
  { simple: 'Configuration', stereotype: 'configuration' },
  { simple: 'SpringBootApplication', stereotype: 'application' },
  { simple: 'Controller', stereotype: 'controller' },
  { simple: 'RestController', stereotype: 'rest-controller' },
];

const HTTP_MAPPING_ANNOTATIONS = new Map<string, string | undefined>([
  ['GetMapping', 'GET'],
  ['PostMapping', 'POST'],
  ['PutMapping', 'PUT'],
  ['DeleteMapping', 'DELETE'],
  ['PatchMapping', 'PATCH'],
  ['RequestMapping', undefined],
]);

export interface InfrastructureFacts {
  dataRepositories: DataRepositoryFact[];
  fragments: FragmentFact[];
  beans: BeanFact[];
  endpoints: EndpointFact[];
  configurationFiles: ProjectFileFact[];
  gaps: ScanGap[];
}

export function emptyInfrastructureFacts(): InfrastructureFacts {
  return {
    dataRepositories: [],
    fragments: [],
    beans: [],
    endpoints: [],
    configurationFiles: [],
    gaps: [],
  };
}

export function extractInfrastructureFromCompilationUnit(
  cst: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  moduleDirectory: string,
  javaFile: string,
  discoveredViewXml: Set<string>,
  discoveredXmlResources: Set<string>,
): InfrastructureFacts {
  const out = emptyInfrastructureFacts();
  const ordinary = firstChild<CstNode>(cst, 'ordinaryCompilationUnit');
  const typeDecl = ordinary
    ? firstChild<CstNode>(ordinary, 'typeDeclaration')
    : firstChild<CstNode>(cst, 'typeDeclaration');
  if (!typeDecl) {
    return out;
  }

  const pkg = ctx.packageName || packageFromJavaFile(javaFile);

  for (const classDecl of (typeDecl.children.classDeclaration ?? []) as CstNode[]) {
    mergeInfrastructure(
      out,
      extractFromClass(
        classDecl,
        source,
        ctx,
        moduleId,
        moduleDirectory,
        javaFile,
        pkg,
        discoveredViewXml,
        discoveredXmlResources,
      ),
    );
  }
  for (const ifaceDecl of (typeDecl.children.interfaceDeclaration ?? []) as CstNode[]) {
    mergeInfrastructure(
      out,
      extractFromInterface(ifaceDecl, source, ctx, moduleId, javaFile, pkg),
    );
  }
  return out;
}

function mergeInfrastructure(target: InfrastructureFacts, next: InfrastructureFacts): void {
  target.dataRepositories.push(...next.dataRepositories);
  target.fragments.push(...next.fragments);
  target.beans.push(...next.beans);
  target.endpoints.push(...next.endpoints);
  target.configurationFiles.push(...next.configurationFiles);
  target.gaps.push(...next.gaps);
}

function extractFromClass(
  classDecl: CstNode,
  source: string,
  _ctx: JavaCompilationUnitContext,
  moduleId: string,
  moduleDirectory: string,
  javaFile: string,
  pkg: string,
  discoveredViewXml: Set<string>,
  discoveredXmlResources: Set<string>,
): InfrastructureFacts {
  const out = emptyInfrastructureFacts();
  const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
  if (!normal) {
    return out;
  }

  const typeId = firstChild<CstNode>(normal, 'typeIdentifier');
  const className = childTokens(typeId, 'Identifier')[0]?.image;
  if (!className) {
    return out;
  }
  const fqn = pkg.length > 0 ? `${pkg}.${className}` : className;
  const idTok = childTokens(typeId, 'Identifier')[0];
  const classProvenance = idTok ? provenanceFromNode(idTok, javaFile) : provenanceFromNode(classDecl, javaFile);

  const classAnnotations = collectAnnotations(
    (classDecl.children.classModifier ?? []) as CstNode[],
    source,
  );

  if (hasAnnotation(classAnnotations, 'ViewController')) {
    return out;
  }

  const fragmentDesc = hasAnnotation(classAnnotations, 'FragmentDescriptor');
  const extendsFragment = extendsTypeSimple(normal, source, 'Fragment');
  if (fragmentDesc || extendsFragment) {
    const descriptorValue =
      fragmentDesc?.members.get('value') ??
      fragmentDesc?.members.get('path') ??
      fragmentDesc?.members.get('id');
    const candidates = descriptorValue
      ? resolveDescriptorCandidates(pkg, moduleDirectory, descriptorValue)
      : [];
    const resolved = pickExistingDescriptorPath(
      candidates,
      discoveredViewXml,
      discoveredXmlResources,
    );
    out.fragments.push({
      id: fragmentNodeId(fqn),
      name: className,
      fqn,
      descriptorPath: resolved ?? descriptorValue,
      controllerPath: javaFile,
      moduleId,
      provenance: classProvenance,
    });
  }

  const classProfileExpressions = profileExpressionsFromAnnotations(classAnnotations, source);

  const stereotype = resolveStereotype(classAnnotations);
  if (stereotype) {
    const beanName = annotationStringValue(classAnnotations, stereotype.annotation);
    out.beans.push({
      id: beanNodeId(fqn),
      name: className,
      fqn,
      packageName: pkg,
      stereotype: stereotype.stereotype,
      beanName,
      profileExpressions: classProfileExpressions,
      referencedEntityIds: [],
      moduleId,
      provenance: classProvenance,
    });
  }

  if (hasAnnotation(classAnnotations, 'Configuration')) {
    out.beans.push(
      ...extractProfileBeanMethods(classDecl, source, javaFile, fqn, className, pkg, moduleId, classProfileExpressions),
    );
  }

  if (stereotype?.stereotype === 'application') {
    out.configurationFiles.push({
      id: projectFileNodeId(javaFile),
      path: javaFile,
      moduleId,
      provenance: classProvenance,
    });
  }

  if (isSecurityConfigurationClass(className, classAnnotations, normal, source)) {
    out.configurationFiles.push({
      id: projectFileNodeId(javaFile),
      path: javaFile,
      moduleId,
      provenance: classProvenance,
    });
  }

  const restAnn = hasAnnotation(classAnnotations, 'RestController');
  const controllerAnn = hasAnnotation(classAnnotations, 'Controller');
  if ((restAnn || controllerAnn) && !hasAnnotation(classAnnotations, 'Route')) {
    const requestMapping = hasAnnotation(classAnnotations, 'RequestMapping');
    const basePath =
      mappingPathFromAnnotation(requestMapping) ??
      mappingPathFromAnnotation(restAnn) ??
      mappingPathFromAnnotation(controllerAnn);
    const routes = extractHttpRoutes(classDecl, source, javaFile);
    out.endpoints.push({
      id: endpointNodeId(fqn),
      name: className,
      fqn,
      moduleId,
      basePath,
      routes,
      provenance: classProvenance,
    });
  }

  return out;
}

function extractFromInterface(
  ifaceDecl: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  javaFile: string,
  pkg: string,
): InfrastructureFacts {
  const out = emptyInfrastructureFacts();
  const normal = firstChild<CstNode>(ifaceDecl, 'normalInterfaceDeclaration');
  if (!normal) {
    return out;
  }
  const typeId = firstChild<CstNode>(normal, 'typeIdentifier');
  const className = childTokens(typeId, 'Identifier')[0]?.image;
  if (!className) {
    return out;
  }
  const fqn = pkg.length > 0 ? `${pkg}.${className}` : className;
  const idTok = childTokens(typeId, 'Identifier')[0];
  const prov = idTok ? provenanceFromNode(idTok, javaFile) : provenanceFromNode(ifaceDecl, javaFile);

  const repoTypes = collectRepositorySuperTypes(normal, source, ctx);
  for (const repo of repoTypes) {
    out.dataRepositories.push({
      id: dataRepositoryNodeId(fqn),
      name: className,
      fqn,
      packageName: pkg,
      entityClassName: repo.entitySimple,
      idType: repo.idType,
      moduleId,
      provenance: prov,
    });
    out.beans.push({
      id: beanNodeId(fqn),
      name: className,
      fqn,
      packageName: pkg,
      stereotype: 'repository',
      referencedEntityIds: [],
      moduleId,
      provenance: prov,
    });
  }

  const ifaceAnnotations = collectAnnotations(
    (ifaceDecl.children.interfaceModifier ?? []) as CstNode[],
    source,
  );
  const stereotype = resolveStereotype(ifaceAnnotations);
  if (stereotype) {
    out.beans.push({
      id: beanNodeId(fqn),
      name: className,
      fqn,
      packageName: pkg,
      stereotype: stereotype.stereotype,
      beanName: annotationStringValue(ifaceAnnotations, stereotype.annotation),
      profileExpressions: profileExpressionsFromAnnotations(ifaceAnnotations, source),
      referencedEntityIds: [],
      moduleId,
      provenance: prov,
    });
  }

  return out;
}

function collectRepositorySuperTypes(
  normal: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
): { entitySimple: string; idType: string }[] {
  const results: { entitySimple: string; idType: string }[] = [];
  const extendsInterfaces = findNodesByName(normal, 'interfaceType');
  for (const iface of extendsInterfaces) {
    const text = sliceSource(iface, source).replace(/\s+/g, '');
    const match = text.match(
      /(?:JmixDataRepository|CrudRepository|JpaRepository|PagingAndSortingRepository)<([^,>]+),([^>]+)>/,
    );
    if (!match) {
      continue;
    }
    const entityRef = match[1]!.trim();
    const idRef = match[2]!.trim();
    const entitySimple = simpleNameFromTypeRef(entityRef, ctx);
    const idSimple = simpleNameFromTypeRef(idRef, ctx);
    results.push({ entitySimple, idType: idSimple });
  }
  return results;
}

function simpleNameFromTypeRef(ref: string, ctx: JavaCompilationUnitContext): string {
  const resolved = resolveJavaTypeName(ref, ctx);
  const parts = (resolved || ref).split('.');
  return parts[parts.length - 1] ?? ref;
}

function extendsTypeSimple(normal: CstNode, source: string, simple: string): boolean {
  const extendsClause = firstChild<CstNode>(normal, 'classExtends');
  if (!extendsClause) {
    return false;
  }
  const classType = firstChild<CstNode>(extendsClause, 'classType');
  if (!classType) {
    return false;
  }
  const text = sliceSource(classType, source).replace(/\s+/g, ' ').trim();
  const base = text.includes('<') ? text.slice(0, text.indexOf('<')) : text;
  return base.split('.').pop() === simple;
}

function resolveStereotype(
  annotations: ParsedAnnotation[],
): { annotation: string; stereotype: BeanStereotype } | null {
  for (const { simple, stereotype } of STEREOTYPE_ANNOTATIONS) {
    if (hasAnnotation(annotations, simple)) {
      return { annotation: simple, stereotype };
    }
  }
  return null;
}

function profileArrayStrings(profile: ParsedAnnotation, source: string): string[] | undefined {
  const text = sliceSource(profile.node, source);
  const open = text.indexOf('{');
  const close = text.lastIndexOf('}');
  if (open < 0 || close < open) {
    return undefined;
  }
  const values: string[] = [];
  for (const m of text.slice(open + 1, close).matchAll(/"([^"]*)"/g)) {
    values.push(m[1]!);
  }
  return values;
}

function profileExpressionsFromAnnotations(
  annotations: ParsedAnnotation[],
  source: string,
): string[] | undefined {
  const profile = hasAnnotation(annotations, 'Profile');
  if (!profile) {
    return undefined;
  }
  // Array form means any of the listed profiles (OR).
  const strings = profileArrayStrings(profile, source) ?? annotationMemberStrings(profile, 'value', source);
  if (strings.length > 1) {
    return [strings.map((v) => '(' + v + ')').join(' | ')];
  }
  if (strings.length === 1) {
    return strings;
  }
  const scalar = profile.members.get('value');
  if (scalar !== undefined) {
    const t = scalar.trim();
    if (t.length > 0) {
      return [stripAnnotationQuotes(t)];
    }
  }
  return undefined;
}

function stripAnnotationQuotes(token: string): string {
  const t = token.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

function extractProfileBeanMethods(
  classDecl: CstNode,
  source: string,
  javaFile: string,
  enclosingFqn: string,
  className: string,
  pkg: string,
  moduleId: string,
  classProfileExpressions: string[] | undefined,
): BeanFact[] {
  const beans: BeanFact[] = [];
  const methods = findNodesByName(classDecl, 'methodDeclaration');
  for (const method of methods) {
    const mods = (method.children.methodModifier ?? []) as CstNode[];
    const anns = collectAnnotations(mods, source);
    if (!hasAnnotation(anns, 'Bean')) {
      continue;
    }
    const methodProfileExpressions = profileExpressionsFromAnnotations(anns, source);
    // Conditions of the enclosing @Configuration and of the @Bean method apply together.
    const profileExpressions = [
      ...(classProfileExpressions ?? []),
      ...(methodProfileExpressions ?? []),
    ];
    if (profileExpressions.length === 0) {
      continue;
    }
    const methodName = methodIdentifierName(method);
    if (!methodName) {
      continue;
    }
    const beanFqn = `${enclosingFqn}#${methodName}`;
    beans.push({
      id: beanNodeId(beanFqn),
      name: `${className}.${methodName}`,
      fqn: enclosingFqn,
      packageName: pkg,
      stereotype: 'configuration',
      beanMethod: methodName,
      profileExpressions,
      referencedEntityIds: [],
      moduleId,
      provenance: provenanceFromNode(method, javaFile),
    });
  }
  return beans;
}

function annotationStringValue(annotations: ParsedAnnotation[], simple: string): string | undefined {
  const ann = hasAnnotation(annotations, simple);
  if (!ann) {
    return undefined;
  }
  return ann.members.get('value') ?? ann.members.get('name');
}

function isSecurityConfigurationClass(
  className: string,
  annotations: ParsedAnnotation[],
  normal: CstNode,
  source: string,
): boolean {
  if (/SecurityConfiguration$/i.test(className) && hasAnnotation(annotations, 'Configuration')) {
    return true;
  }
  if (!hasAnnotation(annotations, 'Configuration')) {
    return false;
  }
  const body = findNodesByName(normal, 'classBody')[0];
  if (!body) {
    return false;
  }
  const text = sliceSource(body, source);
  return text.includes('SecurityFilterChain');
}

function mappingPathFromAnnotation(ann: ParsedAnnotation | null | undefined): string | undefined {
  if (!ann) {
    return undefined;
  }
  return (
    ann.members.get('path') ??
    ann.members.get('value') ??
    (ann.members.size === 0 ? '' : undefined)
  );
}

function extractHttpRoutes(classDecl: CstNode, source: string, javaFile: string): EndpointRouteFact[] {
  const routes: EndpointRouteFact[] = [];
  const methods = findNodesByName(classDecl, 'methodDeclaration');
  for (const method of methods) {
    const mods = (method.children.methodModifier ?? []) as CstNode[];
    const anns = collectAnnotations(mods, source);
    let httpMethod: string | undefined;
    let pathAnn: ParsedAnnotation | undefined;
    for (const [simple, method] of HTTP_MAPPING_ANNOTATIONS) {
      const hit = hasAnnotation(anns, simple);
      if (hit) {
        httpMethod = method;
        pathAnn = hit;
        break;
      }
    }
    if (!pathAnn) {
      continue;
    }
    const methodName = methodIdentifierName(method);
    if (!methodName) {
      continue;
    }
    const path = mappingPathFromAnnotation(pathAnn) ?? '';
    const header = firstChild<CstNode>(method, 'methodHeader');
    const resultType = header ? firstChild<CstNode>(header, 'result') : undefined;
    const unannType = resultType ? firstChild<CstNode>(resultType, 'unannType') : undefined;
    const returnType = unannType ? typeTextFromUnannType(unannType, source) : undefined;
    routes.push({
      httpMethod,
      path,
      methodName,
      returnType: returnType || undefined,
      provenance: provenanceFromNode(method, javaFile),
    });
  }
  return routes;
}

function methodIdentifierName(method: CstNode): string | undefined {
  const header = firstChild<CstNode>(method, 'methodHeader');
  const methodId = header ? firstChild<CstNode>(header, 'methodDeclarator') : undefined;
  const id = methodId ? childTokens(methodId, 'Identifier')[0]?.image : undefined;
  return id;
}

export function resolveDataRepositoryEntities(
  repos: DataRepositoryFact[],
  entities: EntityFact[],
): DataRepositoryFact[] {
  const bySimple = new Map<string, EntityFact[]>();
  for (const e of entities) {
    const simple = e.fqn.split('.').pop() ?? e.fqn;
    const list = bySimple.get(simple) ?? [];
    list.push(e);
    bySimple.set(simple, list);
  }
  return repos.map((r) => {
    const matches = bySimple.get(r.entityClassName) ?? [];
    const entity = matches.length === 1 ? matches[0] : matches.find((e) => e.fqn.endsWith(`.${r.entityClassName}`));
    return entity ? { ...r, entityId: entity.id } : r;
  });
}

export function attachBeanEntityRefs(
  beans: BeanFact[],
  entities: EntityFact[],
  javaSources: Map<string, string>,
): BeanFact[] {
  const entitySimpleNames = new Set(
    entities.map((e) => e.fqn.split('.').pop() ?? e.fqn),
  );
  const byFqn = new Map(entities.map((e) => [e.fqn.split('.').pop() ?? e.fqn, e.id]));

  return beans.map((bean) => {
    const source = javaSources.get(bean.fqn) ?? [...javaSources.entries()].find(([k]) => k.endsWith(bean.name))?.[1];
    if (!source) {
      return bean;
    }
    const refs = new Set<string>();
    for (const simple of entitySimpleNames) {
      const re = new RegExp(`\\b${simple}\\b`);
      if (re.test(source)) {
        const id = byFqn.get(simple);
        if (id) {
          refs.add(id);
        }
      }
    }
    if (refs.size === 0) {
      return bean;
    }
    return {
      ...bean,
      referencedEntityIds: [...refs].sort(),
      entityRefConfidence: 'heuristic' as const,
    };
  });
}

export function buildJavaSourcesByFqn(
  modules: { discoveredFiles: { javaFiles: string[] } }[],
  readSource: (path: string) => string | null,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const mod of modules) {
    for (const rel of mod.discoveredFiles.javaFiles) {
      const text = readSource(rel);
      if (!text) {
        continue;
      }
      const pkgMatch = text.match(/^\s*package\s+([\w.]+)\s*;/m);
      const pkg = pkgMatch?.[1] ?? packageFromJavaFile(rel);
      const classMatch = text.match(/(?:class|interface)\s+(\w+)/);
      const className = classMatch?.[1];
      if (className) {
        const fqn = pkg ? `${pkg}.${className}` : className;
        map.set(fqn, text);
      }
    }
  }
  return map;
}