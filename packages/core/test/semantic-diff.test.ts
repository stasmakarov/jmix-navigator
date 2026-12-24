import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  assertValidGitRef,
  buildSemanticDiff,
  renderSemanticDiffMarkdown,
  scanProject,
} from '../src/index.js';

const FIXTURE = path.join(
  import.meta.dirname,
  'fixtures',
  'jmix-entities-mini',
);

function initGitRepo(dir: string): void {
  const run = (args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  run(['init']);
  run(['branch', '-M', 'main']);
  run(['config', 'user.email', 't@example.com']);
  run(['config', 'user.name', 'Test']);
}

describe('buildSemanticDiff', () => {
  it('rejects git refs that look like CLI flags', () => {
    expect(() => assertValidGitRef('--output=evil')).toThrow(/leading '-'/);
    expect(() => assertValidGitRef('-n')).toThrow(/leading '-'/);
  });

  it('rejects git refs with whitespace or control characters', () => {
    expect(() => assertValidGitRef('main\n')).toThrow(/whitespace or control/);
    expect(() => assertValidGitRef('ref with space')).toThrow(/whitespace or control/);
  });

  it('detects added, removed, and modified semantic nodes between commits', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-semantic-diff-'));
    try {
      cpSync(FIXTURE, tmp, { recursive: true });
      initGitRepo(tmp);
      const run = (args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });
      run(['add', '.']);
      run(['commit', '-m', 'base']);

      mkdirSync(path.join(tmp, 'core/src/main/java/com/fixture/service'), { recursive: true });
      mkdirSync(path.join(tmp, 'core/src/main/java/com/fixture/view'), { recursive: true });
      mkdirSync(path.join(tmp, 'core/src/main/java/com/fixture/security'), { recursive: true });
      mkdirSync(path.join(tmp, 'core/src/main/resources/com/fixture/liquibase'), { recursive: true });
      mkdirSync(path.join(tmp, 'core/src/main/resources/com/fixture/view'), { recursive: true });

      writeFileSync(
        path.join(tmp, 'core/src/main/java/com/fixture/service/OrderService.java'),
        `package com.fixture.service;

import org.springframework.stereotype.Service;

@Service
public class OrderService {
}
`,
        'utf8',
      );

      writeFileSync(
        path.join(tmp, 'core/src/main/resources/com/fixture/liquibase/changelog.xml'),
        `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="1" author="fixture">
    <createTable tableName="ORDER_AUDIT">
      <column name="ID" type="UUID"/>
    </createTable>
  </changeSet>
</databaseChangeLog>`,
        'utf8',
      );

      writeFileSync(
        path.join(tmp, 'core/src/main/resources/com/fixture/view/customer-list-view.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>
<view xmlns="http://jmix.io/schema/flowui/view" title="Customers">
  <layout/>
</view>`,
        'utf8',
      );

      writeFileSync(
        path.join(tmp, 'core/src/main/java/com/fixture/security/AuditReaderRole.java'),
        `package com.fixture.security;

import com.fixture.entity.Order;
import io.jmix.security.role.annotation.EntityPolicy;
import io.jmix.security.role.annotation.ResourceRole;

@ResourceRole(name = "Audit Reader", code = "audit-reader")
@EntityPolicy(entityClass = Order.class, actions = { "READ" })
public interface AuditReaderRole {}
`,
        'utf8',
      );

      writeFileSync(
        path.join(tmp, 'core/src/main/java/com/fixture/view/CustomerListView.java'),
        `package com.fixture.view;

import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.*;

@Route(value = "customers", layout = io.jmix.flowui.app.main.StandardMainView.class)
@ViewController("Customer.list")
@ViewDescriptor("customer-list-view.xml")
public class CustomerListView extends StandardListView<com.fixture.entity.Customer> {
}
`,
        'utf8',
      );

      const customerPath = path.join(tmp, 'core/src/main/java/com/fixture/entity/Customer.java');
      const customerSrc = readFileSync(customerPath, 'utf8');
      writeFileSync(
        customerPath,
        customerSrc.replace('@Table(name = "FIXT_CUSTOMER")', '@Table(name = "FIXT_CUSTOMER_V2")'),
        'utf8',
      );

      run(['add', '.']);
      run(['commit', '-m', 'head']);

      const diff = await buildSemanticDiff(tmp, { baseRef: 'HEAD~1', headRef: 'HEAD' });
      expect(diff.baseCommit).toBeTruthy();
      expect(diff.headCommit).toBeTruthy();
      expect(diff.summary.services.added).toBeGreaterThanOrEqual(1);
      expect(diff.summary.liquibaseChangesets.added).toBeGreaterThanOrEqual(1);
      expect(diff.summary.views.added).toBeGreaterThanOrEqual(1);
      expect(diff.summary.roles.added).toBeGreaterThanOrEqual(1);
      expect(diff.entities.modified.some((m) => m.changes.includes('tableName'))).toBe(true);

      const md = renderSemanticDiffMarkdown(diff);
      expect(md).toContain('schemaVersion:');
      expect(md).toContain('entities:');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 120_000);

  it('compares base ref archive against working tree when headRef is omitted', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-semantic-wt-'));
    try {
      cpSync(FIXTURE, tmp, { recursive: true });
      initGitRepo(tmp);
      const run = (args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });
      run(['add', '.']);
      run(['commit', '-m', 'base']);

      mkdirSync(path.join(tmp, 'core/src/main/java/com/fixture/service'), { recursive: true });
      writeFileSync(
        path.join(tmp, 'core/src/main/java/com/fixture/service/WorkingTreeService.java'),
        `package com.fixture.service;

import org.springframework.stereotype.Service;

@Service
public class WorkingTreeService {}
`,
        'utf8',
      );

      const current = await scanProject(tmp);
      const diff = await buildSemanticDiff(tmp, { baseRef: 'HEAD', currentModel: current });
      expect(diff.headRef).toBe('WORKING_TREE');
      expect(diff.summary.services.added).toBeGreaterThanOrEqual(1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 120_000);

  it('excludes cursorignored entities from semantic diff', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-semantic-ignore-'));
    try {
      cpSync(FIXTURE, tmp, { recursive: true });
      writeFileSync(path.join(tmp, '.cursorignore'), 'secret/**\n', 'utf8');
      initGitRepo(tmp);
      const run = (args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });
      run(['add', '.']);
      run(['commit', '-m', 'base']);

      mkdirSync(path.join(tmp, 'core/src/main/java/secret'), { recursive: true });
      writeFileSync(
        path.join(tmp, 'core/src/main/java/secret/SecretEntity.java'),
        `package secret;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

@JmixEntity
@Entity
@Table(name = "SECRET_TBL")
public class SecretEntity {
    @Id
    private UUID id;
}
`,
        'utf8',
      );
      run(['add', 'core/src/main/java/secret/SecretEntity.java']);
      run(['commit', '-m', 'add secret entity']);

      const diff = await buildSemanticDiff(tmp, { baseRef: 'HEAD~1', headRef: 'HEAD' });
      const secretAdded = diff.entities.added.some((e) => e.fqn === 'secret.SecretEntity');
      expect(secretAdded).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 120_000);
});