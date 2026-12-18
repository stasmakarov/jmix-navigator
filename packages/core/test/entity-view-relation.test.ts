import { describe, expect, it } from 'vitest';

import { buildProjectIndexes } from '../src/indexes/project-indexes.js';
import {
  classifyEntityViewRelation,
  listViewsForEntity,
} from '../src/index.js';
import { entityNodeId, scanProject } from '../src/index.js';

const VIEWS_MINI = 'test/fixtures/jmix-views-mini';
const E2E = 'test/fixtures/jmix-composite-e2e';

describe('classifyEntityViewRelation', () => {
  it('treats foreign option-loader collection on a detail view as uses', async () => {
    const scan = await scanProject(VIEWS_MINI);
    const indexes = buildProjectIndexes(scan);
    const draftId = entityNodeId('com.fixture.entity.Draft');
    const userId = entityNodeId('com.fixture.entity.User');
    const detail = scan.views.find((v) => v.viewId === 'Draft.detail')!;

    const forDraft = classifyEntityViewRelation(indexes, detail, draftId);
    expect(forDraft.relationKind).toBe('detail');
    expect(forDraft.lookup).toBe(false);

    const forUser = classifyEntityViewRelation(indexes, detail, userId);
    expect(forUser.relationKind).toBe('uses');
    expect(forUser.evidence.some((e) => e.includes('usersDc'))).toBe(true);
  });

  it('keeps StandardListView as list with lookup flag when @LookupComponent is present', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = listViewsForEntity(scan, ticketId);
    const list = result.views.find((v) => v.viewId === 'Ticket.list');
    expect(list?.relationKind).toBe('list');
    expect(list?.lookup).toBe(true);
  });

  it('uses relationKind lookup for a non-StandardListView lookup screen', async () => {
    const scan = await scanProject(VIEWS_MINI);
    const userId = entityNodeId('com.fixture.entity.User');
    const result = listViewsForEntity(scan, userId);
    const picker = result.views.find((v) => v.viewId === 'user.picker');
    expect(picker?.relationKind).toBe('lookup');
    expect(picker?.lookup).toBe(true);
  });
});