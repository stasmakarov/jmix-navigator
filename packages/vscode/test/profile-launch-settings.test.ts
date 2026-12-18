import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSpringConfigIndex, scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import {
  listProfileCandidates,
  modulesForProfileName,
  profileNameAmbiguousAcrossModules,
} from '../src/spring-config/profile-launch-settings.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures',
);

describe('profile launch settings', () => {
  it('detects ambiguous profile names across modules', async () => {
    const scan = await scanProject(path.join(FIXTURES, 'spring-config-multi'));
    const index = await buildSpringConfigIndex(scan);
    expect(profileNameAmbiguousAcrossModules(index, 'dev')).toBe(true);
    expect(modulesForProfileName(index, 'dev').length).toBe(2);
    const candidates = listProfileCandidates(index);
    const devPicks = candidates.filter((c) => c.profileName === 'dev');
    expect(devPicks).toHaveLength(2);
    expect(new Set(devPicks.map((c) => c.pickId)).size).toBe(2);
    expect(devPicks.every((c) => c.label.includes(':'))).toBe(true);
  });
});