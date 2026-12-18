import type { ListRolesForViewResult } from '../queries/roles-for-view.js';
import type { RolesForEntityRow } from '../queries/roles-for-entity.js';
import type { ViewsForEntityRow } from '../queries/views-for-entity.js';
import type { EntityCardModel } from './entity-card-types.js';
import type { ViewContextModel } from './view-context-types.js';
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

function countUniqueIgnoredViewFiles(model: ViewContextModel, rules: CursorIgnoreRules): number {
  const ignored = new Set<string>();
  const track = (file?: string) => {
    if (file && pathIgnored(file, rules)) {
      ignored.add(file);
    }
  };

  track(model.header.controllerFile);
  track(model.header.controllerProvenance.file);
  track(model.header.descriptorFile);
  track(model.header.descriptorProvenance?.file);
  for (const dc of model.dataContainers) {
    track(dc.provenance.file);
  }
  for (const role of model.roles) {
    track(role.provenance.file);
    for (const p of role.policies) {
      track(p.provenance.file);
    }
  }
  for (const m of model.menuItems) {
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

function filterViewDiagnostics(
  model: ViewContextModel,
  rules: CursorIgnoreRules,
): ViewContextModel['diagnostics'] {
  return {
    violations: model.diagnostics.violations.filter(
      (r) => filterProvenanceRow(r, rules) !== undefined,
    ),
    unknown: model.diagnostics.unknown.filter((r) => filterProvenanceRow(r, rules) !== undefined),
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
  };
}

export function filterViewContextForExport(
  model: ViewContextModel,
  rules: CursorIgnoreRules,
): { model: ViewContextModel; excludedPathCount: number } {
  const excludedPathCount = countUniqueIgnoredViewFiles(model, rules);
  const filterRows = <T extends { provenance: { file: string } }>(rows: T[]): T[] =>
    rows.filter((r) => !pathIgnored(r.provenance.file, rules));

  const controllerIgnored = model.header.controllerFile
    ? pathIgnored(model.header.controllerFile, rules)
    : false;
  const controllerProvIgnored = pathIgnored(model.header.controllerProvenance.file, rules);
  const descriptorIgnored = model.header.descriptorFile
    ? pathIgnored(model.header.descriptorFile, rules)
    : false;
  const descriptorProvIgnored = model.header.descriptorProvenance
    ? pathIgnored(model.header.descriptorProvenance.file, rules)
    : false;

  const header = {
    ...model.header,
    controllerFile: controllerIgnored ? '[excluded]' : model.header.controllerFile,
    controllerPath: controllerIgnored ? '[excluded]' : model.header.controllerPath,
    controllerProvenance: controllerProvIgnored
      ? { ...model.header.controllerProvenance, file: '[excluded]' }
      : model.header.controllerProvenance,
    descriptorFile: descriptorIgnored ? '[excluded]' : model.header.descriptorFile,
    descriptorPath: descriptorIgnored ? '[excluded]' : model.header.descriptorPath,
    descriptorProvenance:
      descriptorProvIgnored && model.header.descriptorProvenance
        ? { ...model.header.descriptorProvenance, file: '[excluded]' }
        : model.header.descriptorProvenance,
  };

  return {
    excludedPathCount,
    model: {
      ...model,
      header,
      dataContainers: filterRows(model.dataContainers),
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
      menuItems: filterRows(model.menuItems),
      diagnostics: filterViewDiagnostics(model, rules),
    },
  };
}

export function maskSecretsInViewContextModel(model: ViewContextModel): ViewContextModel {
  return maskSecretsDeep(model);
}

export function prepareViewContextForExport(
  model: ViewContextModel,
  workspaceRoot?: string,
): { model: ViewContextModel; excludedPathCount: number } {
  let prepared = model;
  let excludedPathCount = 0;

  if (workspaceRoot) {
    const rules = loadCursorIgnoreRules(workspaceRoot);
    if (rules) {
      const filtered = filterViewContextForExport(prepared, rules);
      prepared = filtered.model;
      excludedPathCount = filtered.excludedPathCount;
    }
  }

  return {
    model: maskSecretsInViewContextModel(prepared),
    excludedPathCount,
  };
}

function redactPathField(file: string | undefined, rules: CursorIgnoreRules): string | undefined {
  if (!file) {
    return file;
  }
  return pathIgnored(file, rules) ? '[excluded]' : file;
}

function redactProvenanceRef<T extends { file: string }>(row: T, rules: CursorIgnoreRules): T {
  if (pathIgnored(row.file, rules)) {
    return { ...row, file: '[excluded]' };
  }
  return row;
}

export function prepareViewsForEntityForExport(
  views: ViewsForEntityRow[],
  workspaceRoot?: string,
): ViewsForEntityRow[] {
  let prepared = views;
  if (workspaceRoot) {
    const rules = loadCursorIgnoreRules(workspaceRoot);
    if (rules) {
      prepared = views.map((row) => ({
        ...row,
        descriptorFile: redactPathField(row.descriptorFile, rules),
        descriptorPath: redactPathField(row.descriptorPath, rules),
        descriptorProvenance: row.descriptorProvenance
          ? redactProvenanceRef(row.descriptorProvenance, rules)
          : undefined,
        controllerSource: redactProvenanceRef(row.controllerSource, rules),
      }));
    }
  }
  return maskSecretsDeep(prepared);
}

export function prepareRolesForEntityForExport(
  roles: RolesForEntityRow[],
  workspaceRoot?: string,
): RolesForEntityRow[] {
  let prepared = roles;
  if (workspaceRoot) {
    const rules = loadCursorIgnoreRules(workspaceRoot);
    if (rules) {
      prepared = roles
        .map((row) => {
          if (pathIgnored(row.roleSource.file, rules)) {
            return undefined;
          }
          const attributePolicies = row.attributePolicies
            .map((p) =>
              pathIgnored(p.provenance.file, rules) ? undefined : {
                ...p,
                provenance: redactProvenanceRef(p.provenance, rules),
              },
            )
            .filter((p): p is NonNullable<typeof p> => p !== undefined);
          return {
            ...row,
            roleSource: redactProvenanceRef(row.roleSource, rules),
            attributePolicies,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== undefined);
    }
  }
  return maskSecretsDeep(prepared);
}

export function prepareRolesForViewForExport(
  data: ListRolesForViewResult,
  workspaceRoot?: string,
): ListRolesForViewResult {
  let prepared = data;
  if (workspaceRoot) {
    const rules = loadCursorIgnoreRules(workspaceRoot);
    if (rules) {
      prepared = {
        ...data,
        roles: data.roles
          .map((row) => {
            if (pathIgnored(row.roleSource.file, rules)) {
              return undefined;
            }
            const policies = row.policies
              .map((p) =>
                pathIgnored(p.provenance.file, rules) ? undefined : {
                  ...p,
                  provenance: redactProvenanceRef(p.provenance, rules),
                },
              )
              .filter((p): p is NonNullable<typeof p> => p !== undefined);
            if (policies.length === 0) {
              return undefined;
            }
            return {
              ...row,
              roleSource: redactProvenanceRef(row.roleSource, rules),
              policies,
            };
          })
          .filter((r): r is NonNullable<typeof r> => r !== undefined),
        menuItems: data.menuItems
          .map((m) =>
            pathIgnored(m.provenance.file, rules) ? undefined : {
              ...m,
              provenance: redactProvenanceRef(m.provenance, rules),
            },
          )
          .filter((m): m is NonNullable<typeof m> => m !== undefined),
      };
    }
  }
  return maskSecretsDeep(prepared);
}