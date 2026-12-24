import type { ProjectScanResult } from '../model/index.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';
import { buildProjectIndexes } from '../indexes/project-indexes.js';

export type ThingFinderKind =
  | 'message'
  | 'entity'
  | 'attribute'
  | 'view'
  | 'menu'
  | 'role'
  | 'bean'
  | 'table';

export type ThingFinderMatchedIn =
  | 'message'
  | 'name'
  | 'caption'
  | 'attribute'
  | 'route'
  | 'table';

export interface ThingFinderHit {
  id: string;
  kind: ThingFinderKind;
  label: string;
  module?: string;
  matchedIn: ThingFinderMatchedIn[];
  matchedText: string;
  score: number;
  file?: string;
  line?: number;
}

export interface ThingFinderFacets {
  byKind: Partial<Record<ThingFinderKind, number>>;
  byModule: Record<string, number>;
}

export interface ThingFinderSearchResult {
  query: string;
  hits: ThingFinderHit[];
  facets: ThingFinderFacets;
  totalHits: number;
  truncated: boolean;
}

export interface SearchBusinessTermsOptions {
  limit?: number;
  kinds?: ThingFinderKind[];
  moduleName?: string;
}

const KIND_ORDER: Record<ThingFinderKind, number> = {
  message: 0,
  entity: 1,
  attribute: 2,
  table: 3,
  view: 4,
  menu: 5,
  role: 6,
  bean: 7,
};

function foldCase(text: string): string {
  return text.toLocaleLowerCase();
}

function queryTokens(query: string): string[] {
  return query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((t) => foldCase(t));
}

function scoreMatch(field: string, query: string, tokens: string[]): { score: number; matched: boolean } {
  if (!field) {
    return { score: Number.MAX_SAFE_INTEGER, matched: false };
  }
  const fieldFold = foldCase(field);
  const queryFold = foldCase(query);
  if (fieldFold === queryFold) {
    return { score: 0, matched: true };
  }
  if (fieldFold.startsWith(queryFold)) {
    return { score: 1, matched: true };
  }
  if (fieldFold.includes(queryFold)) {
    return { score: 2, matched: true };
  }
  if (tokens.length > 1 && tokens.every((tok) => fieldFold.includes(tok))) {
    return { score: 3, matched: true };
  }
  if (tokens.length > 1 && tokens.some((tok) => fieldFold.includes(tok))) {
    return { score: 4, matched: true };
  }
  return { score: Number.MAX_SAFE_INTEGER, matched: false };
}

interface Candidate {
  id: string;
  kind: ThingFinderKind;
  label: string;
  module?: string;
  matchedIn: ThingFinderMatchedIn[];
  matchedText: string;
  score: number;
  file?: string;
  line?: number;
}

function pushCandidate(
  list: Candidate[],
  seen: Set<string>,
  candidate: Candidate,
): void {
  const key = `${candidate.kind}|${candidate.id}|${candidate.matchedIn.join('+')}`;
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  list.push(candidate);
}

function considerFields(
  list: Candidate[],
  seen: Set<string>,
  base: Omit<Candidate, 'matchedIn' | 'matchedText' | 'score'>,
  fields: { text: string; matchedIn: ThingFinderMatchedIn }[],
  query: string,
  tokens: string[],
): void {
  let bestScore = Number.MAX_SAFE_INTEGER;
  let matchedText = '';
  const matchedIn: ThingFinderMatchedIn[] = [];
  for (const field of fields) {
    const { score, matched } = scoreMatch(field.text, query, tokens);
    if (!matched) {
      continue;
    }
    if (score < bestScore) {
      bestScore = score;
      matchedText = field.text;
    }
    if (!matchedIn.includes(field.matchedIn)) {
      matchedIn.push(field.matchedIn);
    }
  }
  if (bestScore === Number.MAX_SAFE_INTEGER || matchedIn.length === 0) {
    return;
  }
  pushCandidate(list, seen, {
    ...base,
    matchedIn,
    matchedText,
    score: bestScore,
  });
}

function compareCandidates(a: Candidate, b: Candidate): number {
  if (a.score !== b.score) {
    return a.score - b.score;
  }
  const kindDiff = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  if (kindDiff !== 0) {
    return kindDiff;
  }
  return a.id.localeCompare(b.id);
}

export function searchBusinessTerms(
  model: ProjectScanResult,
  query: string,
  options?: SearchBusinessTermsOptions,
): ThingFinderSearchResult {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: trimmed,
      hits: [],
      facets: { byKind: {}, byModule: {} },
      totalHits: 0,
      truncated: false,
    };
  }
  const limit = options?.limit ?? 100;
  const allowedKinds = options?.kinds ? new Set(options.kinds) : undefined;
  const tokens = queryTokens(trimmed);

  const moduleById = new Map(model.modules.map((m) => [m.id, m]));
  const moduleName = (moduleId: string): string | undefined => moduleById.get(moduleId)?.name;

  const moduleMatches = (moduleId: string): boolean => {
    if (!options?.moduleName) {
      return true;
    }
    return moduleById.get(moduleId)?.name === options.moduleName;
  };

  const candidates: Candidate[] = [];
  const seen = new Set<string>();

  const kindAllowed = (kind: ThingFinderKind): boolean =>
    !allowedKinds || allowedKinds.has(kind);

  if (kindAllowed('message')) {
    for (const entry of model.messageEntries) {
      if (!moduleMatches(entry.moduleId)) {
        continue;
      }
      considerFields(
        candidates,
        seen,
        {
          id: entry.id,
          kind: 'message',
          label: entry.key,
          module: moduleName(entry.moduleId),
          file: normalizeWorkspaceRelativePath(entry.file),
          line: entry.provenance.line,
        },
        [
          { text: entry.key, matchedIn: 'message' },
          { text: entry.value, matchedIn: 'message' },
        ],
        trimmed,
        tokens,
      );
    }
  }

  if (kindAllowed('entity') || kindAllowed('table')) {
    for (const entity of model.entities) {
      if (!moduleMatches(entity.moduleId)) {
        continue;
      }
      if (kindAllowed('entity')) {
        considerFields(
          candidates,
          seen,
          {
            id: entity.id,
            kind: 'entity',
            label: entity.entityName || entity.fqn,
            module: moduleName(entity.moduleId),
            file: normalizeWorkspaceRelativePath(entity.javaFile),
            line: entity.provenance.line,
          },
          [
            { text: entity.entityName, matchedIn: 'name' },
            { text: entity.fqn, matchedIn: 'name' },
          ],
          trimmed,
          tokens,
        );
      }
      if (kindAllowed('table') && entity.tableName) {
        considerFields(
          candidates,
          seen,
          {
            id: `${entity.id}:table`,
            kind: 'table',
            label: entity.tableName,
            module: moduleName(entity.moduleId),
            file: normalizeWorkspaceRelativePath(entity.javaFile),
            line: entity.provenance.line,
          },
          [{ text: entity.tableName, matchedIn: 'table' }],
          trimmed,
          tokens,
        );
      }
    }
  }

  if (kindAllowed('attribute')) {
    const indexes = buildProjectIndexes(model);
    for (const attr of model.attributes) {
      const entity = indexes.entityById.get(attr.entityId);
      if (!entity || !moduleMatches(entity.moduleId)) {
        continue;
      }
      considerFields(
        candidates,
        seen,
        {
          id: attr.id,
          kind: 'attribute',
          label: `${entity.entityName}.${attr.name}`,
          module: moduleName(entity.moduleId),
          file: normalizeWorkspaceRelativePath(attr.provenance.file),
          line: attr.provenance.line,
        },
        [
          { text: attr.name, matchedIn: 'attribute' },
          { text: attr.columnName ?? '', matchedIn: 'attribute' },
        ],
        trimmed,
        tokens,
      );
    }
  }

  if (kindAllowed('view')) {
    for (const view of model.views) {
      if (!moduleMatches(view.moduleId)) {
        continue;
      }
      const fields: { text: string; matchedIn: ThingFinderMatchedIn }[] = [
        { text: view.viewId, matchedIn: 'name' },
      ];
      if (view.descriptorTitle) {
        fields.push({ text: view.descriptorTitle, matchedIn: 'caption' });
      }
      if (view.route) {
        fields.push({ text: view.route, matchedIn: 'route' });
      }
      const file = view.controllerFile ?? view.descriptorFile;
      considerFields(
        candidates,
        seen,
        {
          id: view.id,
          kind: 'view',
          label: view.viewId,
          module: moduleName(view.moduleId),
          file: file ? normalizeWorkspaceRelativePath(file) : undefined,
          line: view.provenance.line,
        },
        fields,
        trimmed,
        tokens,
      );
    }
  }

  if (kindAllowed('menu')) {
    for (const item of model.menuItems) {
      if (item.menuItemKind === 'separator') {
        continue;
      }
      const menu = model.menus.find((m) => m.id === item.menuConfigId);
      const moduleId = menu?.moduleId;
      if (!moduleId || !moduleMatches(moduleId)) {
        continue;
      }
      const fields: { text: string; matchedIn: ThingFinderMatchedIn }[] = [
        { text: item.itemId, matchedIn: 'name' },
      ];
      if (item.title) {
        fields.push({ text: item.title, matchedIn: 'caption' });
      }
      considerFields(
        candidates,
        seen,
        {
          id: item.id,
          kind: 'menu',
          label: item.title ? `${item.itemId} — ${item.title}` : item.itemId,
          module: moduleName(moduleId),
          file: normalizeWorkspaceRelativePath(item.provenance.file),
          line: item.provenance.line,
        },
        fields,
        trimmed,
        tokens,
      );
    }
  }

  if (kindAllowed('role')) {
    for (const role of model.roles) {
      if (!moduleMatches(role.moduleId)) {
        continue;
      }
      const code = role.code ?? role.fqn.split('.').pop() ?? role.fqn;
      considerFields(
        candidates,
        seen,
        {
          id: role.id,
          kind: 'role',
          label: code,
          module: moduleName(role.moduleId),
          file: normalizeWorkspaceRelativePath(role.javaFile),
          line: role.provenance.line,
        },
        [
          { text: code, matchedIn: 'name' },
          { text: role.name ?? '', matchedIn: 'caption' },
          { text: role.fqn, matchedIn: 'name' },
        ],
        trimmed,
        tokens,
      );
    }
  }

  if (kindAllowed('bean')) {
    for (const bean of model.beans) {
      if (!moduleMatches(bean.moduleId)) {
        continue;
      }
      considerFields(
        candidates,
        seen,
        {
          id: bean.id,
          kind: 'bean',
          label: bean.beanName ?? bean.fqn,
          module: moduleName(bean.moduleId),
          file: normalizeWorkspaceRelativePath(bean.provenance.file),
          line: bean.provenance.line,
        },
        [
          { text: bean.beanName ?? '', matchedIn: 'name' },
          { text: bean.fqn, matchedIn: 'name' },
          { text: bean.name, matchedIn: 'name' },
        ],
        trimmed,
        tokens,
      );
    }
  }

  candidates.sort(compareCandidates);

  const facets: ThingFinderFacets = { byKind: {}, byModule: {} };
  for (const c of candidates) {
    facets.byKind[c.kind] = (facets.byKind[c.kind] ?? 0) + 1;
    const modKey = c.module ?? '_unknown';
    facets.byModule[modKey] = (facets.byModule[modKey] ?? 0) + 1;
  }

  const truncated = candidates.length > limit;
  const hits: ThingFinderHit[] = candidates.slice(0, limit).map((c) => ({
    id: c.id,
    kind: c.kind,
    label: c.label,
    module: c.module,
    matchedIn: c.matchedIn,
    matchedText: c.matchedText,
    score: c.score,
    file: c.file,
    line: c.line,
  }));

  return {
    query: trimmed,
    hits,
    facets,
    totalHits: candidates.length,
    truncated,
  };
}