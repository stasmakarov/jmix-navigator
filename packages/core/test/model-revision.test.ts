import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { computeModelRevision, scanProject } from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');
const MINI_ROOT = path.join(FIXTURES, 'jmix-entities-mini');

describe('computeModelRevision', () => {
  it('is stable across two consecutive scans of the same project', async () => {
    const first = await scanProject(E2E_ROOT);
    const second = await scanProject(E2E_ROOT);
    expect(computeModelRevision(first)).toBe(computeModelRevision(second));
    expect(computeModelRevision(first)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('changes when a fact field changes', async () => {
    const scan = await scanProject(MINI_ROOT);
    const before = computeModelRevision(scan);
    expect(scan.attributes.length).toBeGreaterThan(0);

    const mutated = structuredClone(scan);
    const attr = mutated.attributes[0]!;
    mutated.attributes[0] = { ...attr, javaType: `${attr.javaType}-mutated` };
    expect(computeModelRevision(mutated)).not.toBe(before);
  });

  it('matches for the same tree copied under different parent directories', async () => {
    const parentA = await fs.mkdtemp(path.join(os.tmpdir(), 'jmix-nav-rev-a-'));
    const parentB = await fs.mkdtemp(path.join(os.tmpdir(), 'jmix-nav-rev-b-'));
    const copyA = path.join(parentA, 'proj');
    const copyB = path.join(parentB, 'proj');
    try {
      await fs.cp(MINI_ROOT, copyA, { recursive: true });
      await fs.cp(MINI_ROOT, copyB, { recursive: true });
      const scanA = await scanProject(copyA);
      const scanB = await scanProject(copyB);
      expect(scanA.workspaceRoot).not.toBe(scanB.workspaceRoot);
      expect(computeModelRevision(scanA)).toBe(computeModelRevision(scanB));
    } finally {
      await fs.rm(parentA, { recursive: true, force: true });
      await fs.rm(parentB, { recursive: true, force: true });
    }
  });
});