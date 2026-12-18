import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { computeModelRevision, scanProject } from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');

describe('computeModelRevision', () => {
  it('is stable across two consecutive scans of the same project', async () => {
    const first = await scanProject(E2E_ROOT);
    const second = await scanProject(E2E_ROOT);
    expect(computeModelRevision(first)).toBe(computeModelRevision(second));
    expect(computeModelRevision(first)).toMatch(/^[a-f0-9]{64}$/);
  });
});