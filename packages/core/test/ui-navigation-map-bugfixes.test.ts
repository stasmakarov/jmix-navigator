import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildUiNavigationMap,
  mermaidNodeId,
  renderUiNavigationMermaid,
  scanProject,
  SCHEMA_VERSION,
  type UiNavigationMap,
} from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const NAV_ROOT = path.join(FIXTURES, 'jmix-ui-navigation');

function edge(
  map: UiNavigationMap,
  from: string,
  to: string,
  kind: UiNavigationMap['edges'][number]['kind'] = 'navigatesTo',
) {
  return map.edges.find((e) => e.fromViewId === from && e.toViewId === to && e.kind === kind);
}

describe('UI navigation map — PR #51 review fixes', () => {
  it('resolves nested collection property entity for list_create (Question → Answer.detail)', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const create = edge(map, 'Question.detail', 'Answer.detail', 'navigatesTo');
    expect(create).toBeTruthy();
    expect(create!.targetEntityFqn).toBe('com.fixture.entity.Answer');
    expect(map.unreachableViewCandidates.map((c) => c.viewId)).not.toContain('Answer.detail');
  });

  it('entity_lookup inherits formLayout dataContainer when entityPicker omits dataContainer', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const lookup = edge(map, 'TeaserBot.detail', 'TeaserCampaign.lookup', 'opensDialog');
    expect(lookup).toBeTruthy();
    expect(lookup!.targetEntityFqn).toBe('com.fixture.entity.TeaserCampaign');
    expect(map.unreachableViewCandidates.map((c) => c.viewId)).not.toContain('TeaserCampaign.lookup');
    expect(edge(map, 'TeaserBot.detail', 'TeaserBot.list', 'opensDialog')).toBeFalsy();
  });

  it('entity_lookup prefers dedicated *.lookup view over *.list with @LookupComponent', async () => {
    const model = await scanProject(NAV_ROOT);
    const indexViews = model.views.filter((v) => v.entityHintFqn === 'com.fixture.entity.TeaserCampaign');
    expect(indexViews.some((v) => v.viewId === 'TeaserCampaign.list' && v.lookupComponentId)).toBe(true);
    expect(indexViews.some((v) => v.viewId === 'TeaserCampaign.lookup' && v.lookupComponentId)).toBe(true);

    const map = buildUiNavigationMap(NAV_ROOT, model);
    const lookupEdge = edge(map, 'TeaserBot.detail', 'TeaserCampaign.lookup', 'opensDialog');
    expect(lookupEdge).toBeTruthy();
    expect(edge(map, 'TeaserBot.detail', 'TeaserCampaign.list', 'opensDialog')).toBeFalsy();
  });

  it('list_read targets read/detail view; entity_lookup prefers lookup view', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    expect(edge(map, 'Order.list', 'Order.detail', 'navigatesTo')).toBeTruthy();
    const lookup = edge(map, 'Lookup.host', 'user.picker', 'opensDialog');
    expect(lookup).toBeTruthy();
    expect(lookup!.targetEntityFqn).toBe('com.fixture.entity.User');
  });

  it('captures multi-line withViewClass as explicit Java navigation', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const e = map.edges.find(
      (x) =>
        x.fromViewId === 'NavJava.hub' &&
        x.toViewId === 'Order.detail' &&
        x.confidence === 'explicit' &&
        x.sourceKind === 'java',
    );
    expect(e).toBeTruthy();
  });

  it('ignores commented-out navigation and string literals; skips utility Dialogs', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const fromNavHub = map.edges.filter((e) => e.fromViewId === 'NavJava.hub');
    expect(fromNavHub.some((e) => e.evidence[0]?.snippet.includes('// viewNavigators'))).toBe(false);
    expect(
      fromNavHub.filter((e) => e.kind === 'opensDialog' && e.targetExpression?.includes('createMessageDialog')),
    ).toHaveLength(0);
    const commentedListEdge = fromNavHub.find(
      (e) => e.toViewId === 'Order.list' && e.sourceKind === 'java' && e.confidence === 'explicit',
    );
    expect(commentedListEdge).toBeTruthy();
    expect(fromNavHub.filter((e) => e.toViewId === 'Order.list' && e.sourceKind === 'java').length).toBe(1);
  });

  it('resolves UI.navigate("signup") to Signup.view by @Route', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const e = edge(map, 'NavJava.hub', 'Signup.view', 'navigatesTo');
    expect(e?.confidence).toBe('explicit');
  });

  it('assigns distinct Mermaid node ids for a.b vs a-b', () => {
    expect(mermaidNodeId('a.b')).not.toBe(mermaidNodeId('a-b'));
    const map: UiNavigationMap = {
      schemaVersion: SCHEMA_VERSION,
      edges: [
        {
          id: '1',
          kind: 'navigatesTo',
          fromViewId: 'a.b',
          toViewId: 'a-b',
          confidence: 'explicit',
          sourceKind: 'java',
          evidence: [{ file: 'x.java', line: 1, snippet: 'x' }],
        },
      ],
      unreachableViewCandidates: [],
    };
    const mmd = renderUiNavigationMermaid(map);
    expect(mmd).toContain(mermaidNodeId('a.b'));
    expect(mmd).toContain(mermaidNodeId('a-b'));
    const nodeLines = mmd.split('\n').filter((l) => l.includes('["'));
    expect(nodeLines.length).toBe(2);
  });

  it('deduplicates unreachable candidates by view id', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const dupShared = map.unreachableViewCandidates.filter((c) => c.viewId === 'Dup.shared');
    expect(dupShared).toHaveLength(1);
  });
});