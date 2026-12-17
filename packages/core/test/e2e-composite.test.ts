import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SCHEMA_VERSION, entityNodeId, scanProject, type ProjectScanResult } from '../src/index.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');

function sortedNodeIds(result: ProjectScanResult): string[] {
  const ids = [
    ...result.modules.map((m) => m.id),
    ...result.entities.map((e) => e.id),
    ...result.enums.map((e) => e.id),
    ...result.views.map((v) => v.id),
    ...result.viewDataContainers.map((c) => c.id),
  ];
  return [...ids].sort();
}

function stabilityFingerprint(result: ProjectScanResult) {
  return {
    sortedNodeIds: sortedNodeIds(result),
    entityCount: result.entities.length,
    enumCount: result.enums.length,
    viewCount: result.views.length,
    gapKinds: result.gaps.map((g) => g.kind).sort(),
    unresolvedSymbols: result.unresolved.map((u) => u.symbol).filter(Boolean).sort(),
    conflictKinds: result.conflicts.map((c) => c.kind).sort(),
    provenancePairs: [
      ...result.entities.map((e) => ({ id: e.id, file: e.provenance.file, line: e.provenance.line })),
      ...result.views.map((v) => ({ id: v.id, file: v.provenance.file, line: v.provenance.line })),
    ].sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function assertPosixRepoRelative(file: string) {
  expect(file).not.toMatch(/\\/);
  expect(path.isAbsolute(file)).toBe(false);
}

describe('scanProject — jmix-composite-e2e fixture', () => {
  it('schema version, cross-module resolution, stability, and issue taxonomy', async () => {
    const first = await scanProject(E2E_ROOT);
    const second = await scanProject(E2E_ROOT);

    expect(first.schemaVersion).toBe(SCHEMA_VERSION);
    expect(second.schemaVersion).toBe(SCHEMA_VERSION);

    expect(first.jmix.isJmixProject).toBe(true);
    expect(first.jmix.jmixVersion).toBe('3.0.2');

    const moduleNames = first.modules.map((m) => m.name).sort();
    expect(moduleNames).toEqual(['app-admin-root', 'app-common-root', 'root']);

    expect(stabilityFingerprint(first)).toEqual(stabilityFingerprint(second));

    const entityFqns = first.entities.map((e) => e.fqn).sort();
    expect(entityFqns).toEqual([
      'com.e2e.admin.entity.AdminReportDto',
      'com.e2e.admin.entity.IntegrationStub',
      'com.e2e.common.entity.Asset',
      'com.e2e.common.entity.BaseEntity',
      'com.e2e.common.entity.Label',
      'com.e2e.common.entity.Ticket',
      'com.e2e.common.entity.TicketLine',
      'com.e2e.common.entity.TicketSummary',
    ]);
    expect(first.enums.map((e) => e.fqn).sort()).toEqual([
      'com.e2e.common.entity.Priority',
      'com.e2e.common.entity.Severity',
    ]);

    const asset = first.entities.find((e) => e.fqn === 'com.e2e.common.entity.Asset');
    expect(asset?.instanceName?.kind).toBe('field');
    expect(asset?.instanceName?.attributeName).toBe('name');

    const ticket = first.entities.find((e) => e.fqn === 'com.e2e.common.entity.Ticket');
    expect(ticket?.instanceName?.kind).toBe('method');
    expect(ticket?.instanceName?.attributeName).toBe('getDisplayName');

    const dto = first.entities.find((e) => e.fqn === 'com.e2e.admin.entity.AdminReportDto');
    expect(dto?.isDtoEntity).toBe(true);

    const ticketRelations = first.relations.filter((r) => r.entityId === ticket?.id);
    const relationKinds = new Set(ticketRelations.map((r) => r.kind));
    expect(relationKinds).toEqual(
      new Set(['MANY_TO_ONE', 'ONE_TO_MANY', 'ONE_TO_ONE', 'MANY_TO_MANY']),
    );
    expect(ticketRelations.some((r) => r.targetEntityFqn === 'com.e2e.common.entity.Asset')).toBe(
      true,
    );

    const list = first.views.find((v) => v.viewId === 'Ticket.list');
    expect(list?.controllerFqn).toBe('com.e2e.admin.view.TicketListView');
    expect(list?.entityHintFqn).toBe('com.e2e.common.entity.Ticket');
    expect(list?.route).toBe('tickets');

    const ticketsDc = first.viewDataContainers.find((c) => c.containerId === 'ticketsDc');
    expect(ticketsDc?.entityFqn).toBe('com.e2e.common.entity.Ticket');
    expect(ticketsDc?.entityId).toBe(entityNodeId('com.e2e.common.entity.Ticket'));

    const linesDc = first.viewDataContainers.find((c) => c.containerId === 'linesDc');
    expect(linesDc?.containerKind).toBe('collection-property');
    expect(linesDc?.property).toBe('lines');
    expect(linesDc?.entityFqn).toBeUndefined();

    expect(
      first.views.some((v) => v.orphanDescriptor && v.descriptorFile?.includes('orphan-ticket')),
    ).toBe(true);

    const gapKinds = new Set(first.gaps.map((g) => g.kind));
    expect(gapKinds.has('include-build-missing')).toBe(true);
    expect(gapKinds.has('parse-error')).toBe(true);
    expect(first.gaps.some((g) => g.path?.includes('external-engine'))).toBe(true);
    expect(first.gaps.some((g) => g.path?.endsWith('Broken.java'))).toBe(true);
    expect(first.gaps.some((g) => g.path?.includes('broken-ticket-view.xml'))).toBe(true);
    expect(first.gaps.every((g) => !g.path || !g.path.includes('unresolved'))).toBe(true);

    expect(first.unresolved.some((u) => u.symbol === 'com.external.engine.EngineAccount')).toBe(
      true,
    );
    expect(first.unresolved.every((u) => u.kind !== 'parse-error')).toBe(true);
    expect(first.unresolved.length).toBeGreaterThan(0);

    expect(first.conflicts).toEqual([]);

    for (const entity of first.entities) {
      assertPosixRepoRelative(entity.javaFile);
      expect(entity.provenance.line).toBeGreaterThanOrEqual(1);
      assertPosixRepoRelative(entity.provenance.file);
    }

    const listProv = list?.provenance;
    expect(listProv?.line).toBeGreaterThanOrEqual(1);
    if (listProv?.file) {
      assertPosixRepoRelative(listProv.file);
    }
  });
});