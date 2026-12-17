import type { EntityFact, UnresolvedReference } from '../model/index.js';
import { JavaSymbolIndex } from './java-symbol-index.js';

export interface EntityResolveDiag {
  file: string;
  line: number;
  fromPath?: string;
  symbol: string;
  context: string;
}

export function resolveEntityRef(
  typeRef: string | undefined,
  entityNameRef: string | undefined,
  ownerPackage: string,
  index: JavaSymbolIndex,
  unresolved: UnresolvedReference[],
  diag: EntityResolveDiag,
  options?: { skipUnresolvedForEntityNameWildcard?: boolean },
): { entityId?: string; entityFqn?: string } {
  if (typeRef?.trim()) {
    const fqn = resolveEntityFqn(typeRef, ownerPackage, index, unresolved, diag);
    if (fqn) {
      return { entityFqn: fqn, entityId: index.entityByFqn.get(fqn)?.id };
    }
    return {};
  }
  if (entityNameRef?.trim()) {
    const name = entityNameRef.trim();
    if (name === '*' && options?.skipUnresolvedForEntityNameWildcard) {
      return {};
    }
    const matches = index.entitiesByEntityName.get(name) ?? [];
    if (matches.length === 1) {
      return { entityFqn: matches[0].fqn, entityId: matches[0].id };
    }
    if (matches.length > 1) {
      unresolved.push({
        kind: 'unresolved-symbol',
        message: `Ambiguous entity name "${name}" (${matches.length} candidates) (${diag.context})`,
        symbol: name,
        fromPath: diag.fromPath,
        provenance: {
          file: diag.file,
          line: diag.line,
          confidence: 'explicit',
        },
      });
      return {};
    }
    unresolved.push({
      kind: 'missing-type',
      message: `Entity name not found in workspace: ${name} (${diag.context})`,
      symbol: name,
      fromPath: diag.fromPath,
      provenance: {
        file: diag.file,
        line: diag.line,
        confidence: 'explicit',
      },
    });
  }
  return {};
}

export function resolveEntityFqn(
  typeRef: string,
  ownerPackage: string,
  index: JavaSymbolIndex,
  unresolved: UnresolvedReference[],
  diag: EntityResolveDiag,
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

export function packageFromFqn(fqn: string): string {
  const last = fqn.lastIndexOf('.');
  return last >= 0 ? fqn.slice(0, last) : '';
}