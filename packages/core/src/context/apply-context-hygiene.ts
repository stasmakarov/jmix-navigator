import type { EntityCardModel } from './entity-card-types.js';
import type { CursorIgnoreRules } from './cursorignore.js';
import { isPathIgnored, loadCursorIgnoreRules } from './cursorignore.js';
import { maskSecretsInString } from './secret-masking.js';

function pathIgnored(file: string | undefined, rules: CursorIgnoreRules): boolean {
  if (!file) {
    return false;
  }
  return isPathIgnored(file, rules);
}

function countUniqueIgnoredFiles(model: EntityCardModel, rules: CursorIgnoreRules): number {
  const ignored = new Set<string>();
  const track = (file?: string) => {
    if (file && pathIgnored(file, rules)) {
      ignored.add(file);
    }
  };

  track(model.header.javaFile);
  track(model.header.provenance.file);
  for (const a of model.attributes) {
    track(a.provenance.file);
  }
  for (const r of model.relations) {
    track(r.provenance.file);
  }
  for (const role of model.roles) {
    track(role.provenance.file);
    for (const p of role.policies) {
      track(p.provenance.file);
    }
  }
  for (const loc of model.translations) {
    for (const e of loc.entries) {
      track(e.provenance.file);
    }
  }
  for (const v of model.whereItLives.views) {
    track(v.controllerFile);
    track(v.descriptorFile);
  }
  for (const lb of model.whereItLives.liquibase) {
    track(lb.provenance.file);
  }
  for (const m of model.whereItLives.menuItems) {
    track(m.provenance.file);
  }
  const d = model.diagnostics;
  for (const bucket of [
    d.violations,
    d.unknown,
    d.parseErrors,
    d.otherGaps,
    d.unresolved,
    d.conflicts,
  ]) {
    for (const row of bucket) {
      track(row.provenance?.file);
      if ('path' in row && row.path) {
        track(row.path);
      }
    }
  }
  return ignored.size;
}

function filterProvenanceRow<T extends { provenance?: { file: string } }>(
  row: T,
  rules: CursorIgnoreRules,
): T | undefined {
  if (row.provenance && pathIgnored(row.provenance.file, rules)) {
    return undefined;
  }
  return row;
}

export function filterEntityCardModelForExport(
  model: EntityCardModel,
  rules: CursorIgnoreRules,
): { model: EntityCardModel; excludedPathCount: number } {
  const excludedPathCount = countUniqueIgnoredFiles(model, rules);

  const filterRows = <T extends { provenance: { file: string } }>(rows: T[]): T[] =>
    rows.filter((r) => !pathIgnored(r.provenance.file, rules));

  const headerJavaIgnored = pathIgnored(model.header.javaFile, rules);
  const headerProvIgnored = pathIgnored(model.header.provenance.file, rules);
  const header =
    headerJavaIgnored || headerProvIgnored
      ? {
          ...model.header,
          javaFile: headerJavaIgnored ? '[excluded]' : model.header.javaFile,
          provenance: headerProvIgnored
            ? { ...model.header.provenance, file: '[excluded]' }
            : model.header.provenance,
        }
      : model.header;

  return {
    excludedPathCount,
    model: {
      ...model,
      header,
      attributes: filterRows(model.attributes),
      relations: filterRows(model.relations),
      roles: model.roles
        .map((role) => {
          if (pathIgnored(role.provenance.file, rules)) {
            return undefined;
          }
          const policies = filterRows(role.policies);
          if (policies.length === 0) {
            return undefined;
          }
          return { ...role, policies };
        })
        .filter((r): r is NonNullable<typeof r> => r !== undefined),
      translations: model.translations
        .map((loc) => ({
          locale: loc.locale,
          entries: filterRows(loc.entries),
        }))
        .filter((loc) => loc.entries.length > 0),
      whereItLives: {
        views: model.whereItLives.views.filter(
          (v) =>
            (!v.controllerFile || !pathIgnored(v.controllerFile, rules)) &&
            (!v.descriptorFile || !pathIgnored(v.descriptorFile, rules)),
        ),
        liquibase: filterRows(model.whereItLives.liquibase),
        menuItems: filterRows(model.whereItLives.menuItems),
      },
      diagnostics: {
        violations: model.diagnostics.violations.filter(
          (r) => filterProvenanceRow(r, rules) !== undefined,
        ),
        unknown: model.diagnostics.unknown.filter(
          (r) => filterProvenanceRow(r, rules) !== undefined,
        ),
        parseErrors: model.diagnostics.parseErrors.filter((r) => {
          if (r.path && pathIgnored(r.path, rules)) {
            return false;
          }
          return filterProvenanceRow(r, rules) !== undefined;
        }),
        otherGaps: model.diagnostics.otherGaps.filter((r) => {
          if (r.path && pathIgnored(r.path, rules)) {
            return false;
          }
          return filterProvenanceRow(r, rules) !== undefined;
        }),
        unresolved: model.diagnostics.unresolved.filter((r) => {
          if (r.path && pathIgnored(r.path, rules)) {
            return false;
          }
          return filterProvenanceRow(r, rules) !== undefined;
        }),
        conflicts: model.diagnostics.conflicts.filter(
          (r) => filterProvenanceRow(r, rules) !== undefined,
        ),
      },
    },
  };
}

export function applyExportHygiene(markdown: string): string {
  return maskSecretsInString(markdown);
}

function maskSecretsDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return maskSecretsInString(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => maskSecretsDeep(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      out[key] = maskSecretsDeep(child);
    }
    return out as T;
  }
  return value;
}

/** Mask secret patterns in all string fields without changing model shape. */
export function maskSecretsInEntityCardModel(model: EntityCardModel): EntityCardModel {
  return maskSecretsDeep(model);
}

export function prepareEntityCardModelForExport(
  model: EntityCardModel,
  workspaceRoot?: string,
): { model: EntityCardModel; excludedPathCount: number } {
  let prepared = model;
  let excludedPathCount = 0;

  if (workspaceRoot) {
    const rules = loadCursorIgnoreRules(workspaceRoot);
    if (rules) {
      const filtered = filterEntityCardModelForExport(prepared, rules);
      prepared = filtered.model;
      excludedPathCount = filtered.excludedPathCount;
    }
  }

  return {
    model: maskSecretsInEntityCardModel(prepared),
    excludedPathCount,
  };
}