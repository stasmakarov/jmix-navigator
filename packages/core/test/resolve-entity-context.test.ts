import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entityNodeId, scanProject } from '../src/index.js';
import { resolveEntityContextTarget } from '../src/context/resolve-entity-target.js';
import { describe, expect, it } from 'vitest';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

describe('resolveEntityContextTarget', () => {
  it('resolves by node id, FQN, prefixed name, and stripped display name', async () => {
    const e2e = await scanProject(path.join(FIXTURES, 'jmix-composite-e2e'));
    const ticketFqn = 'com.e2e.common.entity.Ticket';
    const ticketId = entityNodeId(ticketFqn);

    expect(resolveEntityContextTarget(e2e, ticketId)).toEqual({
      status: 'resolved',
      entityId: ticketId,
    });
    expect(resolveEntityContextTarget(e2e, ticketFqn)).toEqual({
      status: 'resolved',
      entityId: ticketId,
    });
    expect(resolveEntityContextTarget(e2e, 'e2e_Ticket')).toEqual({
      status: 'resolved',
      entityId: ticketId,
    });
    expect(resolveEntityContextTarget(e2e, 'Ticket')).toEqual({
      status: 'resolved',
      entityId: ticketId,
    });
  });

  it('reports ambiguous short entity names in jmix-entities-mini', async () => {
    const mini = await scanProject(path.join(FIXTURES, 'jmix-entities-mini'));
    const result = resolveEntityContextTarget(mini, 'fixt_Dup');
    expect(result.status).toBe('ambiguous');
    if (result.status === 'ambiguous') {
      expect(result.matches.length).toBe(2);
      expect(result.matches.every((m) => m.resolution === 'ambiguous')).toBe(true);
    }
  });

  it('returns not_found when nothing matches', async () => {
    const mini = await scanProject(path.join(FIXTURES, 'jmix-entities-mini'));
    expect(resolveEntityContextTarget(mini, 'NoSuchEntity_XYZ')).toEqual({ status: 'not_found' });
  });
});