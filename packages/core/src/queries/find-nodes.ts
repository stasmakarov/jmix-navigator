import type {
  EntityFact,
  EnumFact,
  GradleModuleInfo,
  MenuItemFact,
  Provenance,
  ProjectScanResult,
  RoleFact,
} from '../model/index.js';

export type FindNodeKind = 'entity' | 'view' | 'role' | 'enum' | 'menu' | 'message';

export type FindKindFilter = FindNodeKind | 'all';

export type FindMatchResolution = 'resolved' | 'ambiguous';

export interface FindNodeMatch {
  nodeId: string;
  kind: FindNodeKind;
  label: string;
  moduleName?: string;
  provenance: Provenance;
  resolution: FindMatchResolution;
}

export interface FindNodesOptions {
  query: string;
  kind?: FindKindFilter;
  moduleName?: string;
  limit?: number;
  exact?: boolean;
}

export interface FindNodesResult {
  query: string;
  matchCount: number;
  matches: FindNodeMatch[];
  truncated: boolean;
}

const KIND_ORDER: Record<FindNodeKind, number> = {
  entity: 0,
  view: 1,
  role: 2,
  enum: 3,
  menu: 4,
  message: 5,
};

interface ScoredCandidate {
  nodeId: string;
  kind: FindNodeKind;
  label: string;
  moduleId: string;
  provenance: Provenance;
  score: number;
  shortName: string;
}

export function findNodes(scan: ProjectScanResult, options: FindNodesOptions): FindNodesResult {
  const query = options.query;
  const kindFilter = options.kind ?? 'all';
  const limit = options.limit ?? 50;
  const exact = options.exact ?? false;

  const moduleById = new Map(scan.modules.map((m) => [m.id, m]));
  const menuById = new Map(scan.menus.map((m) => [m.id, m]));

  const moduleMatches = (moduleId: string): boolean => {
    if (options.moduleName === undefined) {
      return true;
    }
    return moduleById.get(moduleId)?.name === options.moduleName;
  };

  const candidates: ScoredCandidate[] = [];

  const consider = (
    kind: FindNodeKind,
    fields: string[],
    nodeId: string,
    label: string,
    moduleId: string,
    provenance: Provenance,
    shortName: string,
  ): void => {
    if (kindFilter !== 'all' && kindFilter !== kind) {
      return;
    }
    if (!moduleMatches(moduleId)) {
      return;
    }

    let best: number | null = null;
    for (const field of fields) {
      const score = scoreField(field, query, exact);
      if (score !== null && (best === null || score < best)) {
        best = score;
      }
    }
    if (best === null) {
      return;
    }

    candidates.push({
      nodeId,
      kind,
      label,
      moduleId,
      provenance,
      score: best,
      shortName,
    });
  };

  if (kindFilter === 'all' || kindFilter === 'entity') {
    for (const entity of scan.entities) {
      consider(
        'entity',
        [entity.fqn, entity.entityName],
        entity.id,
        entityLabel(entity),
        entity.moduleId,
        entity.provenance,
        entity.entityName,
      );
    }
  }

  if (kindFilter === 'all' || kindFilter === 'view') {
    for (const view of scan.views) {
      consider(
        'view',
        [view.viewId],
        view.id,
        view.viewId,
        view.moduleId,
        view.provenance,
        view.viewId,
      );
    }
  }

  if (kindFilter === 'all' || kindFilter === 'role') {
    for (const role of scan.roles) {
      const fields = role.code ? [role.code, role.fqn] : [role.fqn];
      consider(
        'role',
        fields,
        role.id,
        roleLabel(role),
        role.moduleId,
        role.provenance,
        roleShortName(role),
      );
    }
  }

  if (kindFilter === 'all' || kindFilter === 'enum') {
    for (const en of scan.enums) {
      consider(
        'enum',
        [en.fqn],
        en.id,
        enumLabel(en),
        en.moduleId,
        en.provenance,
        enumShortName(en),
      );
    }
  }

  if (kindFilter === 'all' || kindFilter === 'menu') {
    for (const item of scan.menuItems) {
      if (item.menuItemKind === 'separator') {
        continue;
      }
      const menu = menuById.get(item.menuConfigId);
      const moduleId = menu?.moduleId;
      if (!moduleId) {
        continue;
      }
      const fields: string[] = [item.itemId];
      if (item.title) {
        fields.push(item.title);
      }
      consider(
        'menu',
        fields,
        item.id,
        menuItemLabel(item),
        moduleId,
        item.provenance,
        item.itemId,
      );
    }
  }

  if (kindFilter === 'all' || kindFilter === 'message') {
    for (const entry of scan.messageEntries) {
      consider(
        'message',
        [entry.key],
        entry.id,
        entry.key,
        entry.moduleId,
        entry.provenance,
        entry.key,
      );
    }
  }

  candidates.sort(compareCandidates);

  const allMatches: FindNodeMatch[] = candidates.map((c) => {
    const ambiguous = isAmbiguousCandidate(candidates, c);
    return {
      nodeId: c.nodeId,
      kind: c.kind,
      label: c.label,
      moduleName: moduleNameFor(moduleById, c.moduleId),
      provenance: c.provenance,
      resolution: ambiguous ? 'ambiguous' : 'resolved',
    };
  });

  const truncated = allMatches.length > limit;
  const matches = allMatches.slice(0, limit);

  return {
    query,
    matchCount: allMatches.length,
    matches,
    truncated,
  };
}

function isAmbiguousCandidate(candidates: ScoredCandidate[], c: ScoredCandidate): boolean {
  const peers = candidates.filter(
    (x) => x.kind === c.kind && x.shortName === c.shortName,
  );
  if (peers.length <= 1) {
    return false;
  }

  if (c.kind === 'message') {
    const moduleIds = new Set(peers.map((x) => x.moduleId));
    return moduleIds.size > 1;
  }

  return true;
}

function scoreField(field: string, query: string, exact: boolean): number | null {
  if (exact) {
    return field === query ? 0 : null;
  }

  const fieldLower = field.toLowerCase();
  const queryLower = query.toLowerCase();
  if (fieldLower === queryLower) {
    return 0;
  }
  if (fieldLower.startsWith(queryLower)) {
    return 1;
  }
  if (fieldLower.includes(queryLower)) {
    return 2;
  }
  return null;
}

function compareCandidates(a: ScoredCandidate, b: ScoredCandidate): number {
  if (a.score !== b.score) {
    return a.score - b.score;
  }
  const kindDiff = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  if (kindDiff !== 0) {
    return kindDiff;
  }
  return a.nodeId.localeCompare(b.nodeId);
}

function moduleNameFor(
  moduleById: Map<string, GradleModuleInfo>,
  moduleId: string,
): string | undefined {
  return moduleById.get(moduleId)?.name;
}

function entityLabel(entity: EntityFact): string {
  return entity.entityName || entity.fqn;
}

function roleLabel(role: RoleFact): string {
  return role.code ?? role.fqn.split('.').pop() ?? role.fqn;
}

function roleShortName(role: RoleFact): string {
  return role.code ?? role.fqn.split('.').pop() ?? role.fqn;
}

function enumLabel(en: EnumFact): string {
  return en.fqn.split('.').pop() ?? en.fqn;
}

function enumShortName(en: EnumFact): string {
  return en.fqn.split('.').pop() ?? en.fqn;
}

function menuItemLabel(item: MenuItemFact): string {
  if (item.title) {
    return `${item.itemId} — ${item.title}`;
  }
  return item.itemId;
}