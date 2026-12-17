import { cp, mkdir, mkdtemp, rm, writeFile, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { createProjectSession, scanProject } from '../src/index.js';
import { normalizeScanResult } from './normalize-scan-result.js';

const SOURCE_FIXTURE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);

async function withTempFixture(
  fn: (root: string) => Promise<void>,
): Promise<void> {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'jmix-e2e-inc-'));
  const root = path.join(parent, 'project');
  await cp(SOURCE_FIXTURE, root, { recursive: true });
  try {
    await fn(root);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}

describe('incremental scan equivalence', () => {
  it('matches cold scanProject after create/edit/break/fix/delete mutations', async () => {
    await withTempFixture(async (root) => {
      const cold0 = normalizeScanResult(await scanProject(root));
      const session = await createProjectSession(root);
      expect(normalizeScanResult(session.getResult())).toEqual(cold0);

      const newEntityPath =
        'app-common/src/main/java/com/e2e/common/entity/Incident.java';
      const newEntityAbs = path.join(root, newEntityPath);
      await mkdir(path.dirname(newEntityAbs), { recursive: true });
      const entitySource = `package com.e2e.common.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

@JmixEntity(name = "e2e_Incident")
@Entity
@Table(name = "E2E_INCIDENT")
public class Incident {
    @Id
    @Column(name = "ID")
    private UUID id;

    @Column(name = "GHOST_COL")
    private String ghost;
}
`;
      await writeFile(newEntityAbs, entitySource, 'utf8');
      let inc = normalizeScanResult(await session.updateFile(newEntityAbs));
      let cold = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold);

      const edited = entitySource.replace('GHOST_COL', 'SUMMARY_COL');
      await writeFile(newEntityAbs, edited, 'utf8');
      inc = normalizeScanResult(await session.updateFile(newEntityAbs));
      cold = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold);

      await writeFile(newEntityAbs, entitySource.replace('public class', 'public clas'), 'utf8');
      inc = normalizeScanResult(await session.updateFile(newEntityAbs));
      cold = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold);

      await writeFile(newEntityAbs, edited, 'utf8');
      inc = normalizeScanResult(await session.updateFile(newEntityAbs));
      cold = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold);

      const viewRel = 'app-admin/src/main/resources/com/e2e/admin/view/ticket-list-view.xml';
      const viewAbs = path.join(root, viewRel);
      const viewText = await import('node:fs/promises').then((fs) => fs.readFile(viewAbs, 'utf8'));
      const brokenView = viewText.replace(
        '<view',
        '<view title="msg://com.e2e.admin.view.missing/Title"',
      );
      await writeFile(viewAbs, brokenView, 'utf8');
      inc = normalizeScanResult(await session.updateFile(viewAbs));
      cold = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold);

      const msgRel = 'app-common/src/main/resources/com/e2e/common/messages.properties';
      const msgAbs = path.join(root, msgRel);
      const msgText = await import('node:fs/promises').then((fs) => fs.readFile(msgAbs, 'utf8'));
      await writeFile(msgAbs, `${msgText}\ncom.e2e.common.entity/Removed.key=bye\n`, 'utf8');
      inc = normalizeScanResult(await session.updateFile(msgAbs));
      cold = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold);

      await unlink(newEntityAbs);
      inc = normalizeScanResult(await session.removeFile(newEntityAbs));
      cold = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold);
    });
  });
});