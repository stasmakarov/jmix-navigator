import type {
  EntityFact,
  RelationFact,
  ScanConflict,
  UnresolvedReference,
} from '../model/index.js';
import type { JavaCompilationUnitContext } from '../scanner/java/imports.js';
import { resolveJavaTypeName } from '../scanner/java/imports.js';
import { JavaSymbolIndex } from './java-symbol-index.js';

export interface ResolveJavaModelResult {
  entities: EntityFact[];
  relations: RelationFact[];
  unresolved: UnresolvedReference[];
  conflicts: ScanConflict[];
}

/** Resolve superclass and relation targets using project entity index only. */
export function resolveJavaModel(
  entities: EntityFact[],
  relations: RelationFact[],
): ResolveJavaModelResult {
  const index = new JavaSymbolIndex(entities);
  const unresolved: UnresolvedReference[] = [];
  const conflicts: ScanConflict[] = [];

  const resolvedEntities = entities.map((e) => ({ ...e }));

  for (const entity of resolvedEntities) {
    if (entity.superclassRef) {
      const sup = resolveEntityFqn(entity.superclassRef, entity.package, index, unresolved, {
        file: entity.javaFile,
        line: entity.provenance.line,
        fromPath: entity.javaFile,
        symbol: entity.superclassRef,
        context: 'superclass',
      });
      if (sup) {
        entity.superclassFqn = sup;
      }
    }
  }

  const resolvedRelations = relations.map((r) => ({ ...r }));
  const entityById = new Map(resolvedEntities.map((e) => [e.id, e]));

  for (const relation of resolvedRelations) {
    const owner = entityById.get(relation.entityId);
    const pkg = owner?.package ?? '';
    if (!relation.targetEntityRef) {
      continue;
    }
    const target = resolveEntityFqn(
      relation.targetEntityRef,
      pkg,
      index,
      unresolved,
      {
        file: relation.provenance.file,
        line: relation.provenance.line,
        fromPath: relation.provenance.file,
        symbol: relation.targetEntityRef,
        context: 'relation',
      },
    );
    if (target) {
      relation.targetEntityFqn = target;
    }
  }

  for (const [entityName, group] of index.entitiesByEntityName) {
    if (group.length > 1) {
      conflicts.push({
        kind: 'duplicate-entity-name',
        message: `Duplicate Jmix entity name "${entityName}" across ${group.length} types`,
        symbol: entityName,
        nodeIds: group.map((e) => e.id),
      });
    }
  }

  return {
    entities: resolvedEntities,
    relations: resolvedRelations,
    unresolved,
    conflicts,
  };
}

interface ResolveDiagContext {
  file: string;
  line: number;
  fromPath: string;
  symbol: string;
  context: string;
}

function resolveEntityFqn(
  typeRef: string,
  ownerPackage: string,
  index: JavaSymbolIndex,
  unresolved: UnresolvedReference[],
  diag: ResolveDiagContext,
): string | undefined {
  const trimmed = typeRef.trim();
  if (!trimmed) {
    return undefined;
  }

  if (trimmed.includes('.')) {
    if (index.entityByFqn.has(trimmed)) {
      return trimmed;
    }
    unresolved.push({
      kind: 'missing-type',
      message: `Entity type not found in workspace: ${trimmed} (${diag.context})`,
      symbol: trimmed,
      fromPath: diag.fromPath,
      provenance: {
        file: diag.file,
        line: diag.line,
        confidence: 'explicit',
      },
    });
    return undefined;
  }

  const pkgCandidate =
    ownerPackage.length > 0 ? `${ownerPackage}.${trimmed}` : trimmed;
  if (index.entityByFqn.has(pkgCandidate)) {
    return pkgCandidate;
  }

  const pkgKey = `${ownerPackage}\0${trimmed}`;
  const inPkg = index.entitiesByPackageAndSimple.get(pkgKey);
  if (inPkg) {
    return inPkg.fqn;
  }

  const matches: EntityFact[] = [];
  for (const entity of index.entityByFqn.values()) {
    if (entity.fqn.endsWith(`.${trimmed}`)) {
      matches.push(entity);
    }
  }
  if (matches.length === 1) {
    return matches[0].fqn;
  }
  if (matches.length > 1) {
    unresolved.push({
      kind: 'unresolved-symbol',
      message: `Ambiguous entity type "${trimmed}" (${matches.length} candidates)`,
      symbol: trimmed,
      fromPath: diag.fromPath,
      provenance: {
        file: diag.file,
        line: diag.line,
        confidence: 'explicit',
      },
    });
    return undefined;
  }

  unresolved.push({
    kind: 'missing-type',
    message: `Entity type not found in workspace: ${trimmed} (${diag.context})`,
    symbol: trimmed,
    fromPath: diag.fromPath,
    provenance: {
      file: diag.file,
      line: diag.line,
      confidence: 'explicit',
    },
  });
  return undefined;
}

/** Build a minimal per-file context for import-aware resolution (future). */
export function compilationContextStub(packageName: string): JavaCompilationUnitContext {
  return {
    packageName,
    singleImports: new Map(),
    wildcardPackages: [],
  };
}

export function resolveTypeWithImports(
  typeRef: string,
  ctx: JavaCompilationUnitContext,
  index: JavaSymbolIndex,
): string | undefined {
  const resolved = resolveJavaTypeName(typeRef, ctx);
  if (index.entityByFqn.has(resolved)) {
    return resolved;
  }
  const simple = typeRef.split('.').pop() ?? typeRef;
  const pkgCandidate =
    ctx.packageName.length > 0 ? `${ctx.packageName}.${simple}` : simple;
  if (index.entityByFqn.has(pkgCandidate)) {
    return pkgCandidate;
  }
  return undefined;
}