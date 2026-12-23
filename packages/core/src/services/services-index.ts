import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { CstNode } from 'java-parser';

import type { BeanFact, ProjectScanResult } from '../model/index.js';
import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { buildJavaSourcesByFqn } from '../scanner/java/extract-infrastructure.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';
import { collectAnnotations, hasAnnotation } from '../scanner/java/annotations.js';
import {
  childTokens,
  findNodesByName,
  firstChild,
  provenanceFromNode,
  sliceSource,
} from '../scanner/java/cst-helpers.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import {
  extractCollectionElementType,
  interfaceTypeText,
  typeTextFromUnannType,
} from '../scanner/java/java-types.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';

export type InjectionKind = 'constructor' | 'field' | 'setter';

export type InjectionResolution = 'resolved' | 'partial' | 'external' | 'unresolved';

export interface InjectionProvenance {
  file: string;
  line: number;
}

export interface ServiceInjectionEdge {
  kind: InjectionKind;
  declaredType: string;
  declaredTypeFqn?: string;
  resolution: InjectionResolution;
  targetBeanId?: string;
  reason?: string;
  provenance: InjectionProvenance;
}

export type ServiceConsumerKind = 'bean' | 'view' | 'endpoint';

export interface ServiceConsumerRef {
  kind: ServiceConsumerKind;
  id: string;
  label: string;
  provenance: InjectionProvenance;
}

export interface ServiceIndexBeanEntry {
  bean: BeanFact;
  dependencies: ServiceInjectionEdge[];
  knownConsumers: ServiceConsumerRef[];
}

export interface ServicesIndex {
  workspaceRoot: string;
  beans: ServiceIndexBeanEntry[];
  byBeanId: Map<string, ServiceIndexBeanEntry>;
}

export interface BuildServicesIndexOptions {
  respectCursorIgnore?: boolean;
  workspaceRoot?: string;
}

export interface ServiceContextResult {
  bean: BeanFact;
  dependencies: ServiceInjectionEdge[];
  knownConsumers: ServiceConsumerRef[];
  partialReasons: string[];
}

const INJECTION_ANNOTATIONS = new Set(['Autowired', 'Inject']);
const WRAPPER_PREFIXES = ['ObjectProvider', 'Provider', 'Optional'];
const JAVA_PRIMITIVE_TYPES = new Set([
  'boolean',
  'byte',
  'char',
  'short',
  'int',
  'long',
  'float',
  'double',
  'void',
]);

function relPath(file: string): string {
  return normalizeWorkspaceRelativePath(file);
}

function prov(file: string, line: number): InjectionProvenance {
  return { file: relPath(file), line };
}

function defaultSpringBeanName(className: string): string {
  if (!className) {
    return className;
  }
  return className.charAt(0).toLowerCase() + className.slice(1);
}

function stripGenerics(raw: string): string {
  const angle = raw.indexOf('<');
  return (angle >= 0 ? raw.slice(0, angle) : raw).trim();
}

function unwrapInjectionType(javaType: string): string {
  const trimmed = javaType.replace(/\s+/g, ' ').trim();
  const inner = extractCollectionElementType(trimmed);
  if (inner) {
    return inner;
  }
  const base = stripGenerics(trimmed);
  const simple = base.split('.').pop() ?? base;
  if (WRAPPER_PREFIXES.includes(simple)) {
    const genericInner = extractCollectionElementType(trimmed);
    if (genericInner) {
      return genericInner;
    }
  }
  return trimmed;
}

function qualifierFromAnnotations(
  modifiers: CstNode[],
  source: string,
): string | undefined {
  for (const mod of modifiers) {
    const anns = collectAnnotations([mod], source);
    const q = hasAnnotation(anns, 'Qualifier');
    const value = q?.members.get('value') ?? q?.members.get('name');
    if (value?.trim()) {
      return value.replace(/^["']|["']$/g, '').trim();
    }
  }
  return undefined;
}

function modifierHasInjectionAnnotation(modifiers: CstNode[], source: string): boolean {
  for (const mod of modifiers) {
    const anns = collectAnnotations([mod], source);
    for (const name of INJECTION_ANNOTATIONS) {
      if (hasAnnotation(anns, name)) {
        return true;
      }
    }
  }
  return false;
}

function modifierHasValueAnnotation(modifiers: CstNode[], source: string): boolean {
  for (const mod of modifiers) {
    const anns = collectAnnotations([mod], source);
    if (hasAnnotation(anns, 'Value')) {
      return true;
    }
  }
  return false;
}

function isJavaPrimitiveType(declaredType: string): boolean {
  return JAVA_PRIMITIVE_TYPES.has(stripGenerics(declaredType.trim()));
}

function shouldSkipInjectionSite(
  declaredType: string,
  modifiers: CstNode[],
  source: string,
): boolean {
  if (isJavaPrimitiveType(declaredType)) {
    return true;
  }
  return modifierHasValueAnnotation(modifiers, source);
}

interface RawInjectionSite {
  kind: InjectionKind;
  declaredType: string;
  qualifier?: string;
  provenance: InjectionProvenance;
  modifiers: CstNode[];
}

function formalParameterNode(param: CstNode): CstNode | undefined {
  return (
    firstChild<CstNode>(param, 'variableParaRegularParameter') ??
    firstChild<CstNode>(param, 'variableArityParameter') ??
    param
  );
}

function typeFromFormalParameter(param: CstNode, source: string): string | undefined {
  const core = formalParameterNode(param);
  if (!core) {
    return undefined;
  }
  const unannType = firstChild<CstNode>(core, 'unannType');
  const unannRef = firstChild<CstNode>(core, 'unannReferenceType');
  const node = unannType ?? unannRef;
  if (!node) {
    return undefined;
  }
  return typeTextFromUnannType(node, source);
}

function formalParameterModifiers(param: CstNode): CstNode[] {
  const core = formalParameterNode(param);
  if (!core) {
    return [];
  }
  return (core.children.variableModifier ?? []) as CstNode[];
}

function extractFieldInjections(
  normal: CstNode,
  source: string,
  javaFile: string,
): RawInjectionSite[] {
  const sites: RawInjectionSite[] = [];
  const classBody = firstChild<CstNode>(normal, 'classBody');
  if (!classBody) {
    return sites;
  }
  for (const bodyDecl of (classBody.children.classBodyDeclaration ?? []) as CstNode[]) {
    const member = firstChild<CstNode>(bodyDecl, 'classMemberDeclaration');
    const field = member ? firstChild<CstNode>(member, 'fieldDeclaration') : undefined;
    if (!field) {
      continue;
    }
    const modifiers = (field.children.fieldModifier ?? []) as CstNode[];
    if (!modifierHasInjectionAnnotation(modifiers, source)) {
      continue;
    }
    const unannType = firstChild<CstNode>(field, 'unannType');
    const unannRef = firstChild<CstNode>(field, 'unannReferenceType');
    const typeNode = unannType ?? unannRef;
    const declaredType = typeNode ? typeTextFromUnannType(typeNode, source) : '';
    if (!declaredType || shouldSkipInjectionSite(declaredType, modifiers, source)) {
      continue;
    }
    const p = provenanceFromNode(field, javaFile);
    sites.push({
      kind: 'field',
      declaredType,
      qualifier: qualifierFromAnnotations(modifiers, source),
      provenance: prov(p.file, p.line),
      modifiers,
    });
  }
  return sites;
}

function extractSetterInjections(
  normal: CstNode,
  source: string,
  javaFile: string,
): RawInjectionSite[] {
  const sites: RawInjectionSite[] = [];
  const classBody = firstChild<CstNode>(normal, 'classBody');
  if (!classBody) {
    return sites;
  }
  for (const bodyDecl of (classBody.children.classBodyDeclaration ?? []) as CstNode[]) {
    const member = firstChild<CstNode>(bodyDecl, 'classMemberDeclaration');
    const method = member ? firstChild<CstNode>(member, 'methodDeclaration') : undefined;
    if (!method) {
      continue;
    }
    const modifiers = (method.children.methodModifier ?? []) as CstNode[];
    if (!modifierHasInjectionAnnotation(modifiers, source)) {
      continue;
    }
    const header = firstChild<CstNode>(method, 'methodHeader');
    const declarator = header ? firstChild<CstNode>(header, 'methodDeclarator') : undefined;
    const formals = declarator ? firstChild<CstNode>(declarator, 'formalParameterList') : undefined;
    const params = formals ? ((formals.children.formalParameter ?? []) as CstNode[]) : [];
    if (params.length !== 1) {
      continue;
    }
    const paramMods = formalParameterModifiers(params[0]!);
    const declaredType = typeFromFormalParameter(params[0]!, source);
    if (
      !declaredType ||
      shouldSkipInjectionSite(declaredType, [...paramMods, ...modifiers], source)
    ) {
      continue;
    }
    const p = provenanceFromNode(method, javaFile);
    sites.push({
      kind: 'setter',
      declaredType,
      qualifier:
        qualifierFromAnnotations(formalParameterModifiers(params[0]!), source) ??
        qualifierFromAnnotations(modifiers, source),
      provenance: prov(p.file, p.line),
      modifiers,
    });
  }
  return sites;
}

function extractConstructorInjections(
  classDecl: CstNode,
  source: string,
  javaFile: string,
): RawInjectionSite[] {
  const sites: RawInjectionSite[] = [];
  const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
  if (!normal) {
    return sites;
  }
  const classBody = firstChild<CstNode>(normal, 'classBody');
  if (!classBody) {
    return sites;
  }
  const constructors: { node: CstNode; modifiers: CstNode[] }[] = [];
  for (const bodyDecl of (classBody.children.classBodyDeclaration ?? []) as CstNode[]) {
    const ctor =
      firstChild<CstNode>(bodyDecl, 'constructorDeclaration') ??
      (() => {
        const member = firstChild<CstNode>(bodyDecl, 'classMemberDeclaration');
        return member ? firstChild<CstNode>(member, 'constructorDeclaration') : undefined;
      })();
    if (ctor) {
      constructors.push({
        node: ctor,
        modifiers: (ctor.children.constructorModifier ?? []) as CstNode[],
      });
    }
  }
  if (constructors.length === 0) {
    return sites;
  }
  const autowiredCtors = constructors.filter((c) =>
    modifierHasInjectionAnnotation(c.modifiers, source),
  );
  const active =
    autowiredCtors.length > 0
      ? autowiredCtors
      : constructors.length === 1
        ? constructors
        : [];
  for (const { node, modifiers } of active) {
    const declarator = firstChild<CstNode>(node, 'constructorDeclarator');
    const formals = declarator ? firstChild<CstNode>(declarator, 'formalParameterList') : undefined;
    const params = formals ? ((formals.children.formalParameter ?? []) as CstNode[]) : [];
    const ctorQualifier = qualifierFromAnnotations(modifiers, source);
    for (const param of params) {
      const paramMods = formalParameterModifiers(param);
      const declaredType = typeFromFormalParameter(param, source);
      if (
        !declaredType ||
        shouldSkipInjectionSite(declaredType, [...paramMods, ...modifiers], source)
      ) {
        continue;
      }
      const p = provenanceFromNode(param, javaFile);
      sites.push({
        kind: 'constructor',
        declaredType,
        qualifier:
          qualifierFromAnnotations(paramMods, source) ?? ctorQualifier,
        provenance: prov(p.file, p.line),
        modifiers,
      });
    }
  }
  return sites;
}

function extractInjectionSitesFromClass(
  classDecl: CstNode,
  source: string,
  javaFile: string,
): RawInjectionSite[] {
  const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
  if (!normal) {
    return [];
  }
  return [
    ...extractConstructorInjections(classDecl, source, javaFile),
    ...extractFieldInjections(normal, source, javaFile),
    ...extractSetterInjections(normal, source, javaFile),
  ];
}

function implementedTypeFqns(normal: CstNode, source: string, ctx: ReturnType<typeof buildCompilationUnitContext>): string[] {
  const fqns: string[] = [];
  const extendsClause = firstChild<CstNode>(normal, 'classExtends');
  if (extendsClause) {
    const classType = firstChild<CstNode>(extendsClause, 'classType');
    if (classType) {
      const text = sliceSource(classType, source).replace(/\s+/g, ' ').trim();
      fqns.push(resolveJavaTypeName(stripGenerics(text), ctx));
    }
  }
  const implementsClause = firstChild<CstNode>(normal, 'classImplements');
  if (implementsClause) {
    const list = firstChild<CstNode>(implementsClause, 'interfaceTypeList');
    if (list) {
      for (const iface of (list.children.interfaceType ?? []) as CstNode[]) {
        const text = interfaceTypeText(iface, source);
        fqns.push(resolveJavaTypeName(stripGenerics(text), ctx));
      }
    }
  }
  return fqns;
}

function hasConditionalAnnotation(classDecl: CstNode, source: string): boolean {
  const modifiers = (classDecl.children.classModifier ?? []) as CstNode[];
  const anns = collectAnnotations(modifiers, source);
  for (const ann of anns) {
    if (/^Conditional/.test(ann.simpleName)) {
      return true;
    }
  }
  return false;
}

function isExternalTypeFqn(fqn: string): boolean {
  return (
    fqn.startsWith('java.') ||
    fqn.startsWith('javax.') ||
    fqn.startsWith('jakarta.') ||
    fqn.startsWith('org.springframework.') ||
    fqn.startsWith('io.jmix.') ||
    fqn.startsWith('com.vaadin.') ||
    fqn.startsWith('org.slf4j.') ||
    fqn.startsWith('com.fasterxml.') ||
    fqn.startsWith('org.apache.') ||
    fqn.startsWith('org.hibernate.') ||
    fqn.startsWith('org.quartz.') ||
    fqn.startsWith('com.sun.') ||
    fqn.startsWith('sun.')
  );
}

interface BeanLookupIndex {
  byId: Map<string, BeanFact>;
  byFqn: Map<string, BeanFact[]>;
  byImplementedFqn: Map<string, BeanFact[]>;
  byBeanName: Map<string, BeanFact[]>;
  conditionalBeanIds: Set<string>;
}

function buildBeanLookup(
  beans: BeanFact[],
  workspaceRoot: string,
  readSource: (rel: string) => string | null,
  isIgnored: (rel: string) => boolean,
): BeanLookupIndex {
  const byId = new Map<string, BeanFact>();
  const byFqn = new Map<string, BeanFact[]>();
  const byImplementedFqn = new Map<string, BeanFact[]>();
  const byBeanName = new Map<string, BeanFact[]>();
  const conditionalBeanIds = new Set<string>();

  for (const bean of beans) {
    if (isIgnored(relPath(bean.provenance.file))) {
      continue;
    }
    byId.set(bean.id, bean);
    const list = byFqn.get(bean.fqn) ?? [];
    list.push(bean);
    byFqn.set(bean.fqn, list);

    const names = new Set<string>();
    if (bean.beanName?.trim()) {
      names.add(bean.beanName.trim());
    }
    names.add(defaultSpringBeanName(bean.name));
    for (const n of names) {
      const l = byBeanName.get(n) ?? [];
      l.push(bean);
      byBeanName.set(n, l);
    }

    const abs = path.join(workspaceRoot, relPath(bean.provenance.file));
    let source: string | null;
    try {
      source = readFileSync(abs, 'utf8');
    } catch {
      source = readSource(relPath(bean.provenance.file));
    }
    if (!source) {
      continue;
    }
    const parsed = parseJavaSource(source, relPath(bean.provenance.file));
    if (!parsed.ok) {
      continue;
    }
    const ctx = buildCompilationUnitContext(parsed.cst);
    for (const classDecl of findNodesByName(parsed.cst, 'classDeclaration')) {
      const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
      const typeId = normal ? firstChild<CstNode>(normal, 'typeIdentifier') : undefined;
      const simple = childTokens(typeId, 'Identifier')[0]?.image;
      if (simple !== bean.name) {
        continue;
      }
      if (hasConditionalAnnotation(classDecl, source)) {
        conditionalBeanIds.add(bean.id);
      }
      for (const ifaceFqn of implementedTypeFqns(normal!, source, ctx)) {
        const l = byImplementedFqn.get(ifaceFqn) ?? [];
        l.push(bean);
        byImplementedFqn.set(ifaceFqn, l);
      }
      break;
    }
  }

  return { byId, byFqn, byImplementedFqn, byBeanName, conditionalBeanIds };
}

function candidatesForType(
  typeFqn: string,
  lookup: BeanLookupIndex,
): BeanFact[] {
  const exact = lookup.byFqn.get(typeFqn) ?? [];
  const impl = lookup.byImplementedFqn.get(typeFqn) ?? [];
  const merged = [...exact, ...impl];
  const seen = new Set<string>();
  const out: BeanFact[] = [];
  for (const b of merged) {
    if (seen.has(b.id)) {
      continue;
    }
    seen.add(b.id);
    out.push(b);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

function resolveInjectionSite(
  site: RawInjectionSite,
  ctx: ReturnType<typeof buildCompilationUnitContext>,
  lookup: BeanLookupIndex,
): ServiceInjectionEdge {
  const unwrapped = unwrapInjectionType(site.declaredType);
  const typeFqn = resolveJavaTypeName(stripGenerics(unwrapped), ctx);
  const base: ServiceInjectionEdge = {
    kind: site.kind,
    declaredType: site.declaredType,
    declaredTypeFqn: typeFqn,
    resolution: 'unresolved',
    provenance: site.provenance,
  };

  if (/ApplicationContext|BeanFactory/.test(stripGenerics(site.declaredType))) {
    return {
      ...base,
      resolution: 'unresolved',
      reason: 'reflection or dynamic Spring lookup',
    };
  }

  let candidates = candidatesForType(typeFqn, lookup);

  if (site.qualifier) {
    const byName = lookup.byBeanName.get(site.qualifier) ?? [];
    candidates = candidates.filter((c) => byName.some((b) => b.id === c.id));
    if (candidates.length === 0) {
      const qualifierOnly = byName;
      if (qualifierOnly.length === 1) {
        candidates = qualifierOnly;
      } else if (qualifierOnly.length > 1) {
        return {
          ...base,
          resolution: 'partial',
          reason: `multiple beans match @Qualifier("${site.qualifier}")`,
        };
      }
    }
  }

  if (candidates.length === 0) {
    if (isExternalTypeFqn(typeFqn)) {
      return { ...base, resolution: 'external', reason: 'type is outside workspace bean index' };
    }
    return { ...base, resolution: 'unresolved', reason: 'no matching workspace Spring bean' };
  }

  if (candidates.length > 1 && !site.qualifier) {
    return {
      ...base,
      resolution: 'partial',
      reason: 'multiple bean implementations without @Qualifier',
    };
  }

  const target = candidates[0]!;
  if (lookup.conditionalBeanIds.has(target.id)) {
    return {
      ...base,
      resolution: 'partial',
      targetBeanId: target.id,
      reason: 'target bean has @Conditional*',
    };
  }

  return {
    ...base,
    resolution: 'resolved',
    targetBeanId: target.id,
  };
}

interface ConsumerDescriptor {
  kind: ServiceConsumerKind;
  id: string;
  label: string;
  javaFile: string;
}

function collectConsumers(model: ProjectScanResult, isIgnored: (rel: string) => boolean): ConsumerDescriptor[] {
  const out: ConsumerDescriptor[] = [];
  const seenFiles = new Set<string>();

  const add = (desc: ConsumerDescriptor) => {
    const file = relPath(desc.javaFile);
    if (isIgnored(file)) {
      return;
    }
    const key = `${desc.kind}:${desc.id}:${file}`;
    if (seenFiles.has(key)) {
      return;
    }
    seenFiles.add(key);
    out.push({ ...desc, javaFile: file });
  };

  for (const bean of model.beans) {
    add({
      kind: 'bean',
      id: bean.id,
      label: bean.fqn,
      javaFile: bean.provenance.file,
    });
  }
  for (const view of model.views) {
    if (!view.controllerFile || !view.controllerFqn) {
      continue;
    }
    add({
      kind: 'view',
      id: view.id,
      label: view.viewId,
      javaFile: view.controllerFile,
    });
  }
  for (const endpoint of model.endpoints) {
    add({
      kind: 'endpoint',
      id: endpoint.id,
      label: endpoint.fqn,
      javaFile: endpoint.provenance.file,
    });
  }
  return out;
}

function dedupeConsumers(list: ServiceConsumerRef[]): ServiceConsumerRef[] {
  const seen = new Set<string>();
  const out: ServiceConsumerRef[] = [];
  for (const c of list) {
    const key = `${c.kind}:${c.id}:${c.provenance.file}:${c.provenance.line}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(c);
  }
  out.sort(
    (a, b) =>
      a.kind.localeCompare(b.kind) ||
      a.id.localeCompare(b.id) ||
      a.provenance.file.localeCompare(b.provenance.file) ||
      a.provenance.line - b.provenance.line,
  );
  return out;
}

export function buildServicesIndex(
  workspaceRoot: string,
  model: ProjectScanResult,
  options?: BuildServicesIndexOptions,
): ServicesIndex {
  const respectCursorIgnore = options?.respectCursorIgnore !== false;
  const root = options?.workspaceRoot ?? workspaceRoot;
  const cursorRules = respectCursorIgnore ? loadCursorIgnoreRules(root) : null;
  const isIgnored = (file: string) =>
    cursorRules ? isPathIgnored(relPath(file), cursorRules) : false;

  const readSource = (rel: string): string | null => {
    try {
      return readFileSync(path.join(root, relPath(rel)), 'utf8');
    } catch {
      return null;
    }
  };

  const visibleBeans = model.beans.filter((b) => !isIgnored(b.provenance.file));
  const lookup = buildBeanLookup(visibleBeans, root, readSource, isIgnored);

  const consumersByTarget = new Map<string, ServiceConsumerRef[]>();
  const dependenciesByBeanId = new Map<string, ServiceInjectionEdge[]>();

  for (const consumer of collectConsumers(model, isIgnored)) {
    const source = readSource(consumer.javaFile);
    if (!source) {
      continue;
    }
    const parsed = parseJavaSource(source, consumer.javaFile);
    if (!parsed.ok) {
      continue;
    }
    const ctx = buildCompilationUnitContext(parsed.cst);
    const classDecls = findNodesByName(parsed.cst, 'classDeclaration');
    if (classDecls.length === 0) {
      continue;
    }
    const sites = extractInjectionSitesFromClass(classDecls[0]!, source, consumer.javaFile);
    for (const site of sites) {
      const edge = resolveInjectionSite(site, ctx, lookup);
      if (consumer.kind === 'bean') {
        const deps = dependenciesByBeanId.get(consumer.id) ?? [];
        deps.push(edge);
        dependenciesByBeanId.set(consumer.id, deps);
      }
      if (edge.targetBeanId && edge.resolution === 'resolved') {
        const refs = consumersByTarget.get(edge.targetBeanId) ?? [];
        refs.push({
          kind: consumer.kind,
          id: consumer.id,
          label: consumer.label,
          provenance: edge.provenance,
        });
        consumersByTarget.set(edge.targetBeanId, refs);
      }
    }
  }

  const entries: ServiceIndexBeanEntry[] = visibleBeans
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((bean) => ({
      bean,
      dependencies: (dependenciesByBeanId.get(bean.id) ?? []).sort(
        (a, b) =>
          a.provenance.file.localeCompare(b.provenance.file) ||
          a.provenance.line - b.provenance.line,
      ),
      knownConsumers: dedupeConsumers(consumersByTarget.get(bean.id) ?? []),
    }));

  const byBeanId = new Map(entries.map((e) => [e.bean.id, e]));
  const wsRel =
    path.resolve(root) === path.resolve(model.workspaceRoot)
      ? '.'
      : normalizeWorkspaceRelativePath(root);
  return {
    workspaceRoot: wsRel,
    beans: entries,
    byBeanId,
  };
}

export function getServiceContext(
  index: ServicesIndex,
  beanIdOrName: string,
): ServiceContextResult | undefined {
  const key = beanIdOrName.trim();
  let entry =
    index.byBeanId.get(key) ??
    index.beans.find(
      (e) =>
        e.bean.fqn === key ||
        e.bean.name === key ||
        e.bean.beanName === key ||
        e.bean.id === key,
    );

  if (!entry) {
    const byName = index.beans.filter(
      (e) => defaultSpringBeanName(e.bean.name) === key,
    );
    if (byName.length === 1) {
      entry = byName[0];
    }
  }

  if (!entry) {
    return undefined;
  }

  const partialReasons = [
    ...new Set(
      entry.dependencies
        .filter((d) => d.resolution === 'partial' && d.reason)
        .map((d) => d.reason as string),
    ),
  ].sort((a, b) => a.localeCompare(b));

  return {
    bean: entry.bean,
    dependencies: entry.dependencies,
    knownConsumers: entry.knownConsumers,
    partialReasons,
  };
}

/** @internal Test helper: list workspace-relative java sources keyed by FQN. */
export function buildWorkspaceJavaSources(
  workspaceRoot: string,
  model: ProjectScanResult,
): Map<string, string> {
  return buildJavaSourcesByFqn(model.modules, (rel) => {
    try {
      return readFileSync(path.join(workspaceRoot, relPath(rel)), 'utf8');
    } catch {
      return null;
    }
  });
}