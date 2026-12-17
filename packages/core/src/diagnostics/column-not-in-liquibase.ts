import type {
  AttributeFact,
  DiagnosticFinding,
  EntityFact,
  GradleModuleInfo,
  RelationFact,
} from '../model/index.js';
import type { LiquibaseColumnModel } from '../resolver/liquibase-table-columns.js';
import {
  camelToUpperSnake,
  normalizeColumnName,
  normalizeTableName,
} from '../resolver/table-names.js';
import { stableDiagnosticId } from './diagnostic-id.js';

export interface ColumnDiagnosticContext {
  modules: GradleModuleInfo[];
  entities: EntityFact[];
  attributes: AttributeFact[];
  relations: RelationFact[];
  liquibaseModel: LiquibaseColumnModel;
}

export function runColumnNotInLiquibaseDiagnostics(
  ctx: ColumnDiagnosticContext,
): DiagnosticFinding[] {
  const findings: DiagnosticFinding[] = [];
  const relationByAttrId = new Map(ctx.relations.map((r) => [r.attributeId, r]));
  const attrsByEntity = new Map<string, AttributeFact[]>();
  for (const attr of ctx.attributes) {
    const list = attrsByEntity.get(attr.entityId) ?? [];
    list.push(attr);
    attrsByEntity.set(attr.entityId, list);
  }

  const jpaEntities = ctx.entities.filter(
    (e) => !e.isDtoEntity && !e.isMappedSuperclass && !e.isEmbeddable,
  );

  const moduleUnknown = new Set<string>();
  const moduleIncludeUnknown = new Set<string>();

  for (const entity of jpaEntities) {
    const moduleId = entity.moduleId;
    const hasLb = ctx.liquibaseModel.moduleHasChangelog.get(moduleId) ?? false;
    if (!hasLb) {
      moduleUnknown.add(moduleId);
      continue;
    }

    if (ctx.liquibaseModel.hasUnresolvedInclude && !moduleIncludeUnknown.has(moduleId)) {
      moduleIncludeUnknown.add(moduleId);
      const mod = ctx.modules.find((m) => m.id === moduleId);
      const prov = {
        file: mod?.discoveredFiles.liquibaseFiles[0] ?? mod?.directory ?? entity.provenance.file,
        line: 1,
        confidence: 'explicit' as const,
      };
      findings.push({
        id: stableDiagnosticId(
          'column-not-in-liquibase',
          `unresolved-include:${moduleId}`,
          prov,
        ),
        ruleId: 'column-not-in-liquibase',
        severity: 'info',
        status: 'unknown',
        subject: `module:${moduleId}`,
        message:
          'Liquibase include graph is partially unresolved; column checks may be incomplete',
        provenance: prov,
      });
    }

    const tableName =
      entity.tableName ??
      (entity.entityName ? camelToUpperSnake(entity.entityName) : undefined);
    if (!tableName) {
      continue;
    }

    const tableKey = `${moduleId}\0${normalizeTableName(tableName)}`;
    const tableState = ctx.liquibaseModel.tables.get(tableKey);
    const moduleHasTrackedTables = [...ctx.liquibaseModel.tables.values()].some(
      (t) => t.moduleId === moduleId && t.tracked,
    );

    if (!tableState?.tracked) {
      if (moduleHasTrackedTables) {
        findings.push({
          id: stableDiagnosticId(
            'column-not-in-liquibase',
            `table-missing:${tableName}`,
            entity.provenance,
            entity.id,
          ),
          ruleId: 'column-not-in-liquibase',
          severity: 'warning',
          status: 'violation',
          entityId: entity.id,
          subject: tableName,
          message: `Entity table "${tableName}" is not described in Liquibase changelogs`,
          provenance: entity.provenance,
        });
      }
      continue;
    }

    if (tableState.opaque) {
      findings.push({
        id: stableDiagnosticId(
          'column-not-in-liquibase',
          `opaque:${tableName}`,
          entity.provenance,
          entity.id,
        ),
        ruleId: 'column-not-in-liquibase',
        severity: 'info',
        status: 'unknown',
        entityId: entity.id,
        subject: tableName,
        message: `Liquibase changes for table "${tableName}" include opaque SQL/custom changes`,
        provenance: entity.provenance,
      });
      continue;
    }

    for (const attr of attrsByEntity.get(entity.id) ?? []) {
      if (attr.transient || attr.embedded) {
        continue;
      }
      const rel = relationByAttrId.get(attr.id);
      if (rel && (rel.kind === 'ONE_TO_MANY' || rel.kind === 'MANY_TO_MANY') && rel.mappedBy) {
        continue;
      }

      if (!attr.columnName) {
        continue;
      }

      const col = normalizeColumnName(attr.columnName);
      if (tableState.columns.has(col)) {
        continue;
      }

      const subject = `${tableName}.${attr.columnName}`;
      findings.push({
        id: stableDiagnosticId('column-not-in-liquibase', subject, attr.provenance, entity.id),
        ruleId: 'column-not-in-liquibase',
        severity: 'warning',
        status: 'violation',
        entityId: entity.id,
        subject,
        message: `Column "${attr.columnName}" on table "${tableName}" is not described in Liquibase`,
        provenance: attr.provenance,
        details: { table: tableName, column: attr.columnName },
      });
    }
  }

  for (const moduleId of moduleUnknown) {
    const mod = ctx.modules.find((m) => m.id === moduleId);
    if (!mod) {
      continue;
    }
    const prov = {
      file: mod.directory,
      line: 1,
      confidence: 'explicit' as const,
    };
    findings.push({
      id: stableDiagnosticId('column-not-in-liquibase', `module:${moduleId}:no-lb`, prov),
      ruleId: 'column-not-in-liquibase',
      severity: 'info',
      status: 'unknown',
      subject: `module:${moduleId}`,
      message: `No Liquibase changelogs in module "${mod.name}"; column checks skipped`,
      provenance: prov,
    });
  }

  findings.sort(
    (a, b) =>
      a.ruleId.localeCompare(b.ruleId) ||
      (a.provenance.file ?? '').localeCompare(b.provenance.file ?? '') ||
      (a.provenance.line ?? 0) - (b.provenance.line ?? 0) ||
      a.subject.localeCompare(b.subject),
  );

  return findings;
}