import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { scanProject, viewNodeId } from '../src/index.js';
import { resolveViewContextTarget } from '../src/context/resolve-view-target.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

describe('resolveViewContextTarget', () => {
  it('resolves Ticket.list by view id and node id on jmix-composite-e2e', async () => {
    const e2e = await scanProject(path.join(FIXTURES, 'jmix-composite-e2e'));
    const ticketListId = viewNodeId('Ticket.list');

    expect(resolveViewContextTarget(e2e, ticketListId)).toEqual({
      status: 'resolved',
      viewNodeId: ticketListId,
    });
    expect(resolveViewContextTarget(e2e, 'Ticket.list')).toEqual({
      status: 'resolved',
      viewNodeId: ticketListId,
    });
  });

  it('reports ambiguous duplicate view ids in jmix-views-mini', async () => {
    const root = await scanProject(path.join(FIXTURES, 'jmix-views-mini'));
    const result = resolveViewContextTarget(root, 'Dup.shared');
    expect(result.status).toBe('ambiguous');
    if (result.status === 'ambiguous') {
      expect(result.matches.length).toBe(2);
      expect(result.matches.every((m) => m.resolution === 'ambiguous')).toBe(true);
    }
  });

  it('returns not_found when nothing matches', async () => {
    const e2e = await scanProject(path.join(FIXTURES, 'jmix-composite-e2e'));
    expect(resolveViewContextTarget(e2e, 'zzz-no-such-view')).toEqual({ status: 'not_found' });
  });
});