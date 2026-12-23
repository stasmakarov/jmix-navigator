import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { buildRoleHeatMatrix, roleNodeId, scanProject } from '../src/index.js';
import type { ProjectScanResult } from '../src/index.js';
import { extractJavaFileFacts } from '../src/scanner/java/extract-file-facts.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');

function assertNoAbsolutePaths(value: unknown, seen = new Set<unknown>()): void {
  if (value === null || value === undefined) {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  if (typeof value === 'string') {
    expect(path.isAbsolute(value)).toBe(false);
    expect(value).not.toMatch(/^[A-Za-z]:\\/);
    return;
  }
  if (Array.isArray(value)) {
    seen.add(value);
    for (const item of value) {
      assertNoAbsolutePaths(item, seen);
    }
    return;
  }
  if (typeof value === 'object') {
    seen.add(value);
    for (const v of Object.values(value as Record<string, unknown>)) {
      assertNoAbsolutePaths(v, seen);
    }
  }
}

function ticketEntityId(scan: ProjectScanResult): string {
  const ticket = scan.entities.find((e) => e.fqn === 'com.e2e.common.entity.Ticket');
  expect(ticket).toBeDefined();
  return ticket!.id;
}

describe('buildRoleHeatMatrix', () => {
  it('maps explicit CRUD, view grants, wildcards, row-level, scope filter, and relative paths', async () => {
    const scan = await scanProject(E2E_ROOT);
    const matrix = buildRoleHeatMatrix(scan);

    assertNoAbsolutePaths(matrix);
    expect(matrix.disclaimer).toMatch(/not effective runtime/i);

    const reader = matrix.roles.find((r) => r.code === 'ticket-reader');
    expect(reader).toBeDefined();
    expect(reader!.scope).toBe('UI');
    expect(reader!.kind).toBe('resource');
    expect(reader!.parents).toEqual([]);

    const ticketId = ticketEntityId(scan);
    const ticketRow = matrix.entities.find((e) => e.entityId === ticketId);
    expect(ticketRow).toBeDefined();
    const readerCell = ticketRow!.cells[reader!.id];
    expect(readerCell.read.state).toBe('explicit');
    expect(readerCell.update.state).toBe('explicit');
    expect(readerCell.create.state).toBe('none');
    expect(readerCell.read.evidence?.file).toMatch(/TicketReaderRole\.java$/);
    expect(readerCell.read.evidence?.file).not.toMatch(/\\/);

    const wildcard = matrix.roles.find((r) => r.code === 'wildcard-pack');
    expect(wildcard).toBeDefined();
    const anyEntity = matrix.entities[0]!;
    const wildCell = anyEntity.cells[wildcard!.id];
    expect(wildCell.read.state).toBe('wildcard');
    expect(wildCell.create.state).toBe('wildcard');

    const rowRole = matrix.roles.find((r) => r.code === 'ticket-row');
    expect(rowRole?.kind).toBe('row-level');
    const rowCell = ticketRow!.cells[rowRole!.id];
    expect(rowCell.read.state).toBe('none');
    expect(rowCell.rowLevelRestrictions.length).toBeGreaterThan(0);
    expect(rowCell.rowLevelRestrictions[0]?.kind).toBe('jpql');

    const ticketList = matrix.views.find((v) => v.viewId === 'Ticket.list');
    expect(ticketList).toBeDefined();
    expect(ticketList!.cells[reader!.id].viewGrant.state).toBe('explicit');

    const uiOnly = buildRoleHeatMatrix(scan, { scope: 'UI' });
    expect(uiOnly.roles.some((r) => r.code === 'ticket-reader')).toBe(true);

    const withoutWildcard = buildRoleHeatMatrix(scan, { includeWildcardRoles: false });
    const wildCellOff = withoutWildcard.entities[0]!.cells[wildcard!.id];
    expect(wildCellOff.read.state).toBe('none');
  });

  it('applies inherited entity grants from extended role interfaces', async () => {
    const scan = await scanProject(E2E_ROOT);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-heat-inherit-'));
    const sub = path.join(dir, 'security');
    mkdirSync(sub, { recursive: true });
    writeFileSync(
      path.join(sub, 'BaseRole.java'),
      `
package com.inherit.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
@ResourceRole(code = "inherit-base")
@EntityPolicy(entityName = "e2e_Ticket", actions = "READ")
public interface BaseRole {}
`,
    );
    writeFileSync(
      path.join(sub, 'DerivedRole.java'),
      `
package com.inherit.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
@ResourceRole(code = "inherit-derived")
public interface DerivedRole extends BaseRole {
  @EntityPolicy(entityName = "e2e_Ticket", actions = "UPDATE")
  void more();
}
`,
    );

    const baseFacts = extractJavaFileFacts(
      `
package com.inherit.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
@ResourceRole(code = "inherit-base")
@EntityPolicy(entityName = "e2e_Ticket", actions = "READ")
public interface BaseRole {}
`,
      'security/BaseRole.java',
      'module:test',
    );
    const derivedFacts = extractJavaFileFacts(
      `
package com.inherit.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
@ResourceRole(code = "inherit-derived")
public interface DerivedRole extends BaseRole {
  @EntityPolicy(entityName = "e2e_Ticket", actions = "UPDATE")
  void more();
}
`,
      'security/DerivedRole.java',
      'module:test',
    );

    const baseRole = baseFacts.roles[0]!;
    const derivedRole = derivedFacts.roles[0]!;
    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      roles: [...scan.roles, baseRole, derivedRole],
      roleEntityPolicies: [
        ...scan.roleEntityPolicies,
        ...baseFacts.roleEntityPolicies.map((p) => ({ ...p, roleId: baseRole.id })),
        ...derivedFacts.roleEntityPolicies.map((p) => ({ ...p, roleId: derivedRole.id })),
      ],
    };

    const baseRolePatched = {
      ...baseRole,
      id: roleNodeId(baseRole.fqn),
      javaFile: 'security/BaseRole.java',
      provenance: { ...baseRole.provenance, file: 'security/BaseRole.java' },
    };
    const derivedRolePatched = {
      ...derivedRole,
      id: roleNodeId(derivedRole.fqn),
      javaFile: 'security/DerivedRole.java',
      provenance: { ...derivedRole.provenance, file: 'security/DerivedRole.java' },
    };
    merged.roles = [...scan.roles, baseRolePatched, derivedRolePatched];
    for (const p of merged.roleEntityPolicies) {
      if (p.roleId === baseRole.id) {
        p.roleId = baseRolePatched.id;
      }
      if (p.roleId === derivedRole.id) {
        p.roleId = derivedRolePatched.id;
      }
    }

    const matrix = buildRoleHeatMatrix(merged);
    const derived = matrix.roles.find((r) => r.code === 'inherit-derived');
    expect(derived?.parents).toEqual(['inherit-base']);

    const ticketId = ticketEntityId(merged);
    const cell = matrix.entities.find((e) => e.entityId === ticketId)!.cells[derived!.id];
    expect(cell.read.state).toBe('inherited');
    expect(cell.read.evidence?.viaRoleCode).toBe('inherit-base');
    expect(cell.update.state).toBe('explicit');
  });

  it('inherits row-level JPQL restrictions from extended row-level roles', async () => {
    const scan = await scanProject(E2E_ROOT);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-heat-row-inherit-'));
    const sub = path.join(dir, 'security');
    mkdirSync(sub, { recursive: true });
    writeFileSync(
      path.join(sub, 'RowBase.java'),
      `
package com.rowinherit.security;
import com.e2e.common.entity.Ticket;
import io.jmix.security.role.annotation.JpqlRowLevelPolicy;
import io.jmix.security.role.annotation.RowLevelRole;
@RowLevelRole(code = "row-base")
@JpqlRowLevelPolicy(entityClass = Ticket.class, where = "{E}.status = 'OPEN'")
public interface RowBase {}
`,
    );
    writeFileSync(
      path.join(sub, 'RowDerived.java'),
      `
package com.rowinherit.security;
import io.jmix.security.role.annotation.RowLevelRole;
@RowLevelRole(code = "row-derived")
public interface RowDerived extends RowBase {}
`,
    );

    const baseFacts = extractJavaFileFacts(
      `
package com.rowinherit.security;
import com.e2e.common.entity.Ticket;
import io.jmix.security.role.annotation.JpqlRowLevelPolicy;
import io.jmix.security.role.annotation.RowLevelRole;
@RowLevelRole(code = "row-base")
@JpqlRowLevelPolicy(entityClass = Ticket.class, where = "{E}.status = 'OPEN'")
public interface RowBase {}
`,
      'security/RowBase.java',
      'module:test',
    );
    const derivedFacts = extractJavaFileFacts(
      `
package com.rowinherit.security;
import io.jmix.security.role.annotation.RowLevelRole;
@RowLevelRole(code = "row-derived")
public interface RowDerived extends RowBase {}
`,
      'security/RowDerived.java',
      'module:test',
    );

    const baseRolePatched = {
      ...baseFacts.roles[0]!,
      id: roleNodeId(baseFacts.roles[0]!.fqn),
      javaFile: 'security/RowBase.java',
      provenance: { ...baseFacts.roles[0]!.provenance, file: 'security/RowBase.java' },
    };
    const derivedRolePatched = {
      ...derivedFacts.roles[0]!,
      id: roleNodeId(derivedFacts.roles[0]!.fqn),
      javaFile: 'security/RowDerived.java',
      provenance: { ...derivedFacts.roles[0]!.provenance, file: 'security/RowDerived.java' },
    };

    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      roles: [...scan.roles, baseRolePatched, derivedRolePatched],
      roleJpqlPolicies: [
        ...scan.roleJpqlPolicies,
        ...baseFacts.roleJpqlPolicies.map((p) => ({ ...p, roleId: baseRolePatched.id })),
      ],
    };

    const matrix = buildRoleHeatMatrix(merged);
    const derived = matrix.roles.find((r) => r.code === 'row-derived');
    expect(derived?.parents).toEqual(['row-base']);

    const ticketId = ticketEntityId(merged);
    const cell = matrix.entities.find((e) => e.entityId === ticketId)!.cells[derived!.id];
    expect(cell.rowLevelRestrictions.length).toBeGreaterThan(0);
    const inherited = cell.rowLevelRestrictions.find((r) => r.viaRoleCode === 'row-base');
    expect(inherited).toBeDefined();
    expect(inherited?.kind).toBe('jpql');
    expect(inherited?.file).toMatch(/RowBase\.java$/);
  });

  it('excludes roles and policy evidence from .cursorignore paths when enabled', async () => {
    const scan = await scanProject(E2E_ROOT);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-heat-ignore-'));
    writeFileSync(path.join(dir, '.cursorignore'), 'ignored/**\n');
    mkdirSync(path.join(dir, 'security'), { recursive: true });
    mkdirSync(path.join(dir, 'ignored'), { recursive: true });
    writeFileSync(
      path.join(dir, 'security/VisibleRole.java'),
      `
package com.ignore.security;
import io.jmix.security.role.annotation.ResourceRole;
@ResourceRole(code = "visible-role")
public interface VisibleRole {}
`,
    );
    writeFileSync(
      path.join(dir, 'ignored/SecretRole.java'),
      `
package com.ignore.hidden;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
@ResourceRole(code = "secret-role")
@EntityPolicy(entityName = "e2e_Ticket", actions = "DELETE")
public interface SecretRole {}
`,
    );

    const visibleFacts = extractJavaFileFacts(
      `
package com.ignore.security;
import io.jmix.security.role.annotation.ResourceRole;
@ResourceRole(code = "visible-role")
public interface VisibleRole {}
`,
      'security/VisibleRole.java',
      'module:test',
    );
    const secretFacts = extractJavaFileFacts(
      `
package com.ignore.hidden;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
@ResourceRole(code = "secret-role")
@EntityPolicy(entityName = "e2e_Ticket", actions = "DELETE")
public interface SecretRole {}
`,
      'ignored/SecretRole.java',
      'module:test',
    );

    const visibleRole = {
      ...visibleFacts.roles[0]!,
      id: roleNodeId(visibleFacts.roles[0]!.fqn),
      javaFile: 'security/VisibleRole.java',
      provenance: { ...visibleFacts.roles[0]!.provenance, file: 'security/VisibleRole.java' },
    };
    const secretRole = {
      ...secretFacts.roles[0]!,
      id: roleNodeId(secretFacts.roles[0]!.fqn),
      javaFile: 'ignored/SecretRole.java',
      provenance: { ...secretFacts.roles[0]!.provenance, file: 'ignored/SecretRole.java' },
    };

    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      roles: [...scan.roles, visibleRole, secretRole],
      roleEntityPolicies: [
        ...scan.roleEntityPolicies,
        ...secretFacts.roleEntityPolicies.map((p) => ({
          ...p,
          roleId: secretRole.id,
          provenance: { ...p.provenance, file: 'ignored/SecretRole.java' },
        })),
      ],
    };

    const withIgnore = buildRoleHeatMatrix(merged, {
      workspaceRoot: dir,
      respectCursorIgnore: true,
    });
    expect(withIgnore.roles.some((r) => r.code === 'secret-role')).toBe(false);
    expect(withIgnore.roles.some((r) => r.code === 'visible-role')).toBe(true);

    const ticketId = ticketEntityId(merged);
    const ticketRow = withIgnore.entities.find((e) => e.entityId === ticketId)!;
    for (const cell of Object.values(ticketRow.cells)) {
      for (const rl of cell.rowLevelRestrictions) {
        expect(rl.file).not.toMatch(/^ignored\//);
      }
    }

    const withoutIgnore = buildRoleHeatMatrix(merged, { workspaceRoot: dir });
    expect(withoutIgnore.roles.some((r) => r.code === 'secret-role')).toBe(true);
  });
});