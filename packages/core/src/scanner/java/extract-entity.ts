import type { CstNode } from 'java-parser';

import type {
  AttributeFact,
  EntityFact,
  EntityInstanceName,
  RelationFact,
  RelationKind,
} from '../../model/index.js';
import { attributeNodeId, entityNodeId } from '../../model/index.js';
import {
  collectAnnotations,
  hasAnnotation,
  isJakartaEmbeddable,
  isJakartaEntity,
  type ParsedAnnotation,
} from './annotations.js';
import {
  childTokens,
  firstChild,
  isToken,
  provenanceFromNode,
  sliceSource,
  walkCst,
} from './cst-helpers.js';
import { resolveJavaTypeName, type JavaCompilationUnitContext } from './imports.js';
import {
  eraseToRawType,
  extractCollectionElementType,
  parseFetchType,
  typeTextFromUnannType,
} from './java-types.js';

export interface ExtractedEntityFacts {
  entities: EntityFact[];
  attributes: AttributeFact[];
  relations: RelationFact[];
}

const RELATION_ANN: Record<string, RelationKind> = {
  ManyToOne: 'MANY_TO_ONE',
  OneToMany: 'ONE_TO_MANY',
  OneToOne: 'ONE_TO_ONE',
  ManyToMany: 'MANY_TO_MANY',
};

export function extractEntityFromClassDeclaration(
  classDecl: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  moduleId: string,
  javaFile: string,
): ExtractedEntityFacts | null {
  const normal = firstChild<CstNode>(classDecl, 'normalClassDeclaration');
  if (!normal) {
    return null;
  }

  const classAnnotations = collectAnnotations(
    (classDecl.children.classModifier ?? []) as CstNode[],
    source,
  );
  if (!qualifiesAsEntity(classAnnotations)) {
    return null;
  }

  const typeId = firstChild<CstNode>(normal, 'typeIdentifier');
  const className = childTokens(typeId, 'Identifier')[0]?.image;
  if (!className) {
    return null;
  }

  const fqn =
    ctx.packageName.length > 0 ? `${ctx.packageName}.${className}` : className;
  const entityId = entityNodeId(fqn);
  const idTok = childTokens(typeId, 'Identifier')[0];
  const classProvenance = idTok
    ? provenanceFromNode(idTok, javaFile)
    : provenanceFromNode(classDecl, javaFile);

  const jmixAnn = hasAnnotation(classAnnotations, 'JmixEntity');
  const jakartaEntity = classAnnotations.find(isJakartaEntity);
  const isMappedSuperclass = Boolean(hasAnnotation(classAnnotations, 'MappedSuperclass'));
  const isEmbeddable = classAnnotations.some(isJakartaEmbeddable);
  const isDtoEntity =
    Boolean(jmixAnn) && !jakartaEntity && !isMappedSuperclass && !isEmbeddable;

  let entityName = className;
  if (jmixAnn?.members.get('name')) {
    entityName = jmixAnn.members.get('name')!;
  } else if (jakartaEntity?.members.get('name')) {
    entityName = jakartaEntity.members.get('name')!;
  }

  const tableAnn = hasAnnotation(classAnnotations, 'Table');
  const tableName = tableAnn?.members.get('name');

  let superclassRef: string | undefined;
  const extendsClause = firstChild<CstNode>(normal, 'classExtends');
  if (extendsClause) {
    const classType = firstChild<CstNode>(extendsClause, 'classType');
    if (classType) {
      superclassRef = typeNameFromClassType(classType, source);
    }
  }

  const instanceName = findInstanceName(normal, source, javaFile);

  const entity: EntityFact = {
    id: entityId,
    moduleId,
    package: ctx.packageName,
    fqn,
    entityName,
    javaFile,
    provenance: classProvenance,
    tableName,
    superclassRef,
    isMappedSuperclass,
    isEmbeddable,
    isDtoEntity,
    instanceName,
  };

  const attributes: AttributeFact[] = [];
  const relations: RelationFact[] = [];

  const body = firstChild<CstNode>(normal, 'classBody');
  if (body) {
    extractMembersFromClassBody(body, source, javaFile, entity, attributes, relations);
    applyEnumAccessorTypeHints(body, source, ctx, attributes);
  }

  return { entities: [entity], attributes, relations };
}

function qualifiesAsEntity(annotations: ParsedAnnotation[]): boolean {
  if (hasAnnotation(annotations, 'JmixEntity')) {
    return true;
  }
  if (hasAnnotation(annotations, 'MappedSuperclass')) {
    return true;
  }
  return annotations.some(isJakartaEntity);
}

function typeNameFromClassType(classType: CstNode, source: string): string {
  return sliceSource(classType, source).replace(/\s+/g, ' ').trim();
}

function findInstanceName(
  normal: CstNode,
  source: string,
  javaFile: string,
): EntityInstanceName | undefined {
  const body = firstChild<CstNode>(normal, 'classBody');
  if (!body) {
    return undefined;
  }
  for (const bodyDecl of (body.children.classBodyDeclaration ?? []) as CstNode[]) {
    const member = firstChild<CstNode>(bodyDecl, 'classMemberDeclaration');
    if (!member) {
      continue;
    }
    const field = firstChild<CstNode>(member, 'fieldDeclaration');
    if (field) {
      const ann = collectAnnotations((field.children.fieldModifier ?? []) as CstNode[], source);
      if (hasAnnotation(ann, 'InstanceName')) {
        const name = fieldVariableName(field);
        const idTok = findFieldNameToken(field);
        if (name && idTok) {
          return {
            attributeName: name,
            kind: 'field',
            provenance: provenanceFromNode(idTok, javaFile),
          };
        }
      }
    }
    const method = firstChild<CstNode>(member, 'methodDeclaration');
    if (method) {
      const ann = collectAnnotations((method.children.methodModifier ?? []) as CstNode[], source);
      if (hasAnnotation(ann, 'InstanceName')) {
        const header = firstChild<CstNode>(method, 'methodHeader');
        const declarator = header ? firstChild<CstNode>(header, 'methodDeclarator') : undefined;
        const methodName = childTokens(declarator, 'Identifier')[0];
        if (methodName) {
          return {
            attributeName: methodName.image,
            kind: 'method',
            provenance: provenanceFromNode(methodName, javaFile),
          };
        }
      }
    }
  }
  return undefined;
}

function extractMembersFromClassBody(
  body: CstNode,
  source: string,
  javaFile: string,
  entity: EntityFact,
  attributes: AttributeFact[],
  relations: RelationFact[],
): void {
  for (const bodyDecl of (body.children.classBodyDeclaration ?? []) as CstNode[]) {
    const member = firstChild<CstNode>(bodyDecl, 'classMemberDeclaration');
    if (!member) {
      continue;
    }
    const field = firstChild<CstNode>(member, 'fieldDeclaration');
    if (field) {
      addFieldMember(field, source, javaFile, entity, attributes, relations);
      continue;
    }
    const method = firstChild<CstNode>(member, 'methodDeclaration');
    if (method) {
      addJmixPropertyMethod(method, source, javaFile, entity, attributes);
    }
  }
}

function fieldHasStaticModifier(field: CstNode): boolean {
  for (const mod of (field.children.fieldModifier ?? []) as CstNode[]) {
    let isStatic = false;
    walkCst(mod, (n) => {
      if (isToken(n) && n.tokenType?.name === 'Static') {
        isStatic = true;
      }
    });
    if (isStatic) {
      return true;
    }
  }
  return false;
}

function addFieldMember(
  field: CstNode,
  source: string,
  javaFile: string,
  entity: EntityFact,
  attributes: AttributeFact[],
  relations: RelationFact[],
): void {
  if (fieldHasStaticModifier(field)) {
    return;
  }
  const fieldAnn = collectAnnotations((field.children.fieldModifier ?? []) as CstNode[], source);
  const unannType = firstChild<CstNode>(field, 'unannType');
  const javaType = typeTextFromUnannType(unannType!, source);
  const name = fieldVariableName(field);
  const idTok = findFieldNameToken(field);
  if (!name || !idTok) {
    return;
  }

  const attr = buildAttribute(entity, name, javaType, fieldAnn, idTok, javaFile);
  attributes.push(attr);

  const relation = buildRelation(entity, attr, fieldAnn, javaType, idTok, javaFile);
  if (relation) {
    relations.push(relation);
  }
}

function addJmixPropertyMethod(
  method: CstNode,
  source: string,
  javaFile: string,
  entity: EntityFact,
  attributes: AttributeFact[],
): void {
  const ann = collectAnnotations((method.children.methodModifier ?? []) as CstNode[], source);
  if (!hasAnnotation(ann, 'JmixProperty')) {
    return;
  }
  const header = firstChild<CstNode>(method, 'methodHeader');
  const result = header ? firstChild<CstNode>(header, 'result') : undefined;
  const unannType = result ? firstChild<CstNode>(result, 'unannType') : undefined;
  const javaType = typeTextFromUnannType(unannType!, source);
  const declarator = header ? firstChild<CstNode>(header, 'methodDeclarator') : undefined;
  const methodTok = childTokens(declarator, 'Identifier')[0];
  if (!methodTok) {
    return;
  }
  const propName = propertyNameFromAccessor(methodTok.image);
  if (!propName) {
    return;
  }
  const attr = buildAttribute(entity, propName, javaType, ann, methodTok, javaFile);
  attributes.push(attr);
}

const ENUM_ID_FIELD_TYPES = new Set(['String', 'Integer', 'int', 'Long', 'long']);

function applyEnumAccessorTypeHints(
  body: CstNode,
  source: string,
  ctx: JavaCompilationUnitContext,
  attributes: AttributeFact[],
): void {
  const attrByName = new Map(attributes.map((a) => [a.name, a]));

  for (const bodyDecl of (body.children.classBodyDeclaration ?? []) as CstNode[]) {
    const member = firstChild<CstNode>(bodyDecl, 'classMemberDeclaration');
    if (!member) {
      continue;
    }
    const method = firstChild<CstNode>(member, 'methodDeclaration');
    if (!method) {
      continue;
    }
    const header = firstChild<CstNode>(method, 'methodHeader');
    const declarator = header ? firstChild<CstNode>(header, 'methodDeclarator') : undefined;
    const methodTok = childTokens(declarator, 'Identifier')[0];
    if (!methodTok || !header) {
      continue;
    }
    const methodName = methodTok.image;

    let propName: string | undefined;
    let typeRef: string | undefined;

    const getterName = propertyNameFromAccessor(methodName);
    if (getterName) {
      const result = firstChild<CstNode>(header, 'result');
      const unannType = result ? firstChild<CstNode>(result, 'unannType') : undefined;
      if (unannType) {
        propName = getterName;
        typeRef = typeTextFromUnannType(unannType, source);
      }
    }

    const setterName = setterPropertyName(methodName);
    if (setterName) {
      const params = declarator ? firstChild<CstNode>(declarator, 'formalParameterList') : undefined;
      const param = params
        ? (firstChild<CstNode>(params, 'formalParameter') ??
          firstChild<CstNode>(params, 'lastFormalParameter'))
        : undefined;
      const paramType = param ? firstChild<CstNode>(param, 'unannType') : undefined;
      if (paramType) {
        propName = setterName;
        typeRef = typeTextFromUnannType(paramType, source);
      }
    }

    if (!propName || !typeRef) {
      continue;
    }
    const attr = attrByName.get(propName);
    if (!attr) {
      continue;
    }
    const storage = eraseToRawType(attr.javaType);
    if (!ENUM_ID_FIELD_TYPES.has(storage)) {
      continue;
    }
    const enumRaw = eraseToRawType(typeRef);
    if (ENUM_ID_FIELD_TYPES.has(enumRaw)) {
      continue;
    }
    attr.enumTypeFqn = resolveJavaTypeName(enumRaw, ctx);
  }
}

function setterPropertyName(methodName: string): string | undefined {
  if (methodName.startsWith('set') && methodName.length > 3) {
    const rest = methodName.slice(3);
    return rest.charAt(0).toLowerCase() + rest.slice(1);
  }
  return undefined;
}

function propertyNameFromAccessor(methodName: string): string | undefined {
  if (methodName.startsWith('get') && methodName.length > 3) {
    const rest = methodName.slice(3);
    return rest.charAt(0).toLowerCase() + rest.slice(1);
  }
  if (methodName.startsWith('is') && methodName.length > 2) {
    const rest = methodName.slice(2);
    return rest.charAt(0).toLowerCase() + rest.slice(1);
  }
  return undefined;
}

function buildAttribute(
  entity: EntityFact,
  name: string,
  javaType: string,
  annotations: ParsedAnnotation[],
  nameToken: { startLine: number; startColumn: number; endLine: number },
  javaFile: string,
): AttributeFact {
  const columnAnn = hasAnnotation(annotations, 'Column');
  const joinAnn = hasAnnotation(annotations, 'JoinColumn');
  const explicitColumn = columnAnn?.members.get('name') ?? joinAnn?.members.get('name');
  const attr: AttributeFact = {
    id: attributeNodeId(entity.fqn, name),
    entityId: entity.id,
    entityFqn: entity.fqn,
    name,
    javaType,
    columnName: explicitColumn,
    provenance: provenanceFromNode(nameToken as never, javaFile),
  };
  if (hasAnnotation(annotations, 'Id')) {
    attr.isId = true;
  }
  if (hasAnnotation(annotations, 'JmixGeneratedValue')) {
    attr.jmixGeneratedValue = true;
  }
  if (hasAnnotation(annotations, 'NotNull')) {
    attr.notNull = true;
  }
  if (jpaMappingForbidsNull(annotations)) {
    attr.jpaNotNullable = true;
  }
  if (hasAnnotation(annotations, 'Version')) {
    attr.version = true;
  }
  if (hasAnnotation(annotations, 'DeletedBy')) {
    attr.deletedBy = true;
  }
  if (hasAnnotation(annotations, 'Composition')) {
    attr.composition = true;
  }
  if (hasAnnotation(annotations, 'Transient')) {
    attr.transient = true;
  }
  if (
    hasAnnotation(annotations, 'Embedded') ||
    hasAnnotation(annotations, 'EmbeddedId')
  ) {
    attr.embedded = true;
  }
  return attr;
}

function annotationBooleanMember(
  ann: ParsedAnnotation | undefined,
  member: string,
): boolean | undefined {
  const raw = ann?.members.get(member)?.trim();
  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }
  return undefined;
}

/** `@Column(nullable = false)` and equivalent JPA `optional = false` mappings. */
function jpaMappingForbidsNull(annotations: ParsedAnnotation[]): boolean {
  if (annotationBooleanMember(hasAnnotation(annotations, 'Column'), 'nullable') === false) {
    return true;
  }
  if (annotationBooleanMember(hasAnnotation(annotations, 'JoinColumn'), 'nullable') === false) {
    return true;
  }
  if (annotationBooleanMember(hasAnnotation(annotations, 'Basic'), 'optional') === false) {
    return true;
  }
  if (annotationBooleanMember(hasAnnotation(annotations, 'ManyToOne'), 'optional') === false) {
    return true;
  }
  if (annotationBooleanMember(hasAnnotation(annotations, 'OneToOne'), 'optional') === false) {
    return true;
  }
  return false;
}

function buildRelation(
  entity: EntityFact,
  attr: AttributeFact,
  annotations: ParsedAnnotation[],
  javaType: string,
  nameToken: { startLine: number },
  javaFile: string,
): RelationFact | undefined {
  for (const [annName, kind] of Object.entries(RELATION_ANN)) {
    const relAnn = hasAnnotation(annotations, annName);
    if (!relAnn) {
      continue;
    }
    let targetRef =
      relAnn.classLiteralMembers.get('targetEntity') ??
      relAnn.classLiteralMembers.get('target');

    if (!targetRef) {
      if (kind === 'ONE_TO_MANY' || kind === 'MANY_TO_MANY') {
        targetRef = extractCollectionElementType(javaType);
      } else {
        targetRef = eraseToRawType(javaType);
      }
    }

    const mappedBy = relAnn.members.get('mappedBy');
    const fetch = parseFetchType(relAnn.members);
    const composition = Boolean(attr.composition);

    return {
      id: `relation:${entity.fqn}.${attr.name}`,
      entityId: entity.id,
      attributeId: attr.id,
      kind,
      targetEntityRef: targetRef,
      mappedBy,
      fetch,
      composition,
      provenance: provenanceFromNode(nameToken as never, javaFile),
    };
  }
  return undefined;
}

function fieldVariableName(field: CstNode): string | undefined {
  const list = firstChild<CstNode>(field, 'variableDeclaratorList');
  const decl = list ? firstChild<CstNode>(list, 'variableDeclarator') : undefined;
  const declId = decl ? firstChild<CstNode>(decl, 'variableDeclaratorId') : undefined;
  return childTokens(declId, 'Identifier')[0]?.image;
}

function findFieldNameToken(field: CstNode) {
  const list = firstChild<CstNode>(field, 'variableDeclaratorList');
  const decl = list ? firstChild<CstNode>(list, 'variableDeclarator') : undefined;
  const declId = decl ? firstChild<CstNode>(decl, 'variableDeclaratorId') : undefined;
  return childTokens(declId, 'Identifier')[0];
}