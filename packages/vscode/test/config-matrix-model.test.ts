import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildConfigMatrixModel } from '../src/spring-config/build-config-matrix-model.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures',
);

describe('buildConfigMatrixModel', () => {
  it('produces base, profile, and effective columns for spring-config-mini', async () => {
    const scan = await scanProject(path.join(FIXTURES, 'spring-config-mini'));
    const moduleId = scan.modules[0]!.id;
    const model = await buildConfigMatrixModel(scan, {
      moduleId,
      profileColumns: ['dev', 'prod'],
      effectiveProfiles: ['dev'],
      maskMode: 'off',
    });
    expect(model.mode).toBe('staticPreview');
    expect(model.columns.map((c) => c.id)).toEqual(
      expect.arrayContaining(['base', 'profile:dev', 'profile:prod', 'effective']),
    );
    expect(model.rows.some((r) => r.key.startsWith('app.'))).toBe(true);
    const devRow = model.rows.find((r) => r.cells['profile:dev']);
    expect(devRow).toBeDefined();
  });
});