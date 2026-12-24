import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildTableLensMetrics,
  DEFAULT_TABLE_LENS_THRESHOLDS,
  scanProject,
} from '../src/index.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);

describe('buildTableLensMetrics', () => {
  it('computes entity and view metrics, summary max values, and anomalies on e2e fixture', async () => {
    const scan = await scanProject(E2E_ROOT);
    const metrics = buildTableLensMetrics(E2E_ROOT, scan);

    expect(metrics.thresholds).toEqual(DEFAULT_TABLE_LENS_THRESHOLDS);
    expect(metrics.summary.totals.entities).toBe(scan.entities.length);
    expect(metrics.summary.totals.views).toBe(scan.views.length);
    expect(metrics.summary.totals.modules).toBe(scan.modules.length);
    expect(metrics.summary.totals.roles).toBe(scan.roles.length);

    const ticket = metrics.entities.find((e) => e.name === 'e2e_Ticket');
    expect(ticket).toBeDefined();
    expect(ticket!.attributeCount).toBeGreaterThan(0);
    expect(ticket!.relationCount).toBeGreaterThan(0);
    expect(ticket!.viewCount).toBeGreaterThan(0);
    expect(ticket!.roleCount).toBeGreaterThan(0);
    expect(ticket!.loc).toBeGreaterThan(10);
    expect(ticket!.module).toBeTruthy();

    expect(metrics.summary.max.entity.loc).toBeGreaterThanOrEqual(ticket!.loc);

    const ticketList = metrics.views.find((v) => v.viewId === 'Ticket.list');
    expect(ticketList).toBeDefined();
    expect(ticketList!.entityName).toBe('e2e_Ticket');
    expect(ticketList!.dataContainerCount).toBeGreaterThan(0);
    expect(ticketList!.anomalies.every((a) => a.threshold > 0 || a.code === 'unreferenced-view')).toBe(
      true,
    );

    const detail = metrics.views.find((v) => v.viewId === 'Ticket.detail');
    expect(detail?.anomalies.some((a) => a.code === 'unreferenced-view')).toBe(false);
    expect(ticketList!.anomalies.some((a) => a.code === 'unreferenced-view')).toBe(false);

    const wildcardOn = metrics.entities.find((e) => e.name === 'e2e_Ticket')!;
    const withWildcard = buildTableLensMetrics(E2E_ROOT, scan, { includeWildcardRoles: true });
    const ticketWild = withWildcard.entities.find((e) => e.id === wildcardOn.id)!;
    expect(ticketWild.roleCount).toBeGreaterThanOrEqual(wildcardOn.roleCount);

    const withoutWildcard = buildTableLensMetrics(E2E_ROOT, scan, {
      includeWildcardRoles: false,
    });
    const wildcardRoleOnly = scan.roles.find((r) => r.code === 'wildcard-pack');
    expect(wildcardRoleOnly).toBeDefined();
    for (const row of withoutWildcard.entities) {
      expect(row.roleCount).toBeLessThan(scan.roles.length);
    }
  });

  it('does not read source outside projectRoot (path traversal)', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ticket = scan.entities.find((e) => e.entityName === 'e2e_Ticket')!;
    const escaped = {
      ...scan,
      entities: [
        ...scan.entities,
        {
          ...ticket,
          id: 'entity:outside-root',
          entityName: 'outside_Entity',
          javaFile: '../outside-root/Escape.java',
        },
      ],
    };
    const metrics = buildTableLensMetrics(E2E_ROOT, escaped);
    const row = metrics.entities.find((e) => e.id === 'entity:outside-root');
    expect(row?.loc).toBe(0);
  });

  it('returns loc 0 for paths covered by .cursorignore', async () => {
    const scan = await scanProject(E2E_ROOT);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'table-lens-ignore-'));
    writeFileSync(path.join(dir, '.cursorignore'), 'ignored/**\n');
    const ignoredDir = path.join(dir, 'ignored');
    mkdirSync(ignoredDir, { recursive: true });
    const ignoredJava = path.join(ignoredDir, 'Secret.java');
    writeFileSync(ignoredJava, 'line1\nline2\nline3\n');

    const merged = {
      ...scan,
      workspaceRoot: dir,
      entities: [
        ...scan.entities,
        {
          ...scan.entities[0]!,
          id: 'entity:ignored',
          fqn: 'ignored.Secret',
          entityName: 'ignored_Secret',
          javaFile: 'ignored/Secret.java',
        },
      ],
    };

    const metrics = buildTableLensMetrics(dir, merged, { respectCursorIgnore: true });
    const ignored = metrics.entities.find((e) => e.id === 'entity:ignored');
    expect(ignored?.loc).toBe(0);

    const metricsOff = buildTableLensMetrics(dir, merged, { respectCursorIgnore: false });
    const ignoredOff = metricsOff.entities.find((e) => e.id === 'entity:ignored');
    expect(ignoredOff?.loc).toBe(4);
  });

  it('flags overloaded entity when attribute threshold is exceeded', async () => {
    const scan = await scanProject(E2E_ROOT);
    const metrics = buildTableLensMetrics(E2E_ROOT, scan, {
      thresholds: { overloadedEntityAttributeCount: 2 },
    });
    const ticket = metrics.entities.find((e) => e.name === 'e2e_Ticket');
    expect(ticket?.anomalies.some((a) => a.code === 'overloaded-entity')).toBe(true);
    expect(metrics.summary.anomalyCounts['overloaded-entity']).toBeGreaterThan(0);
  });
});