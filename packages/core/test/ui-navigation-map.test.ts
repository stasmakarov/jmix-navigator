import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildUiNavigationMap,
  isPathIgnored,
  loadCursorIgnoreRules,
  parseCursorIgnoreContent,
  renderUiNavigationMermaid,
  scanProject,
  type UiNavigationEdge,
  type UiNavigationMap,
} from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const NAV_ROOT = path.join(FIXTURES, 'jmix-ui-navigation');

function assertPosixRepoRelative(file: string) {
  expect(file).not.toMatch(/\\/);
  expect(path.isAbsolute(file)).toBe(false);
}

function edgesByKind(map: UiNavigationMap, kind: UiNavigationEdge['kind']) {
  return map.edges.filter((e) => e.kind === kind);
}

function hasEdge(
  map: UiNavigationMap,
  draft: Partial<UiNavigationEdge> & { kind: UiNavigationEdge['kind']; fromViewId: string },
): UiNavigationEdge | undefined {
  return map.edges.find(
    (e) =>
      e.kind === draft.kind &&
      e.fromViewId === draft.fromViewId &&
      (draft.toViewId === undefined || e.toViewId === draft.toViewId) &&
      (draft.confidence === undefined || e.confidence === draft.confidence),
  );
}

describe('buildUiNavigationMap — jmix-ui-navigation fixture', () => {
  it('collects menu, Java, and XML edges with evidence and confidence', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);

    expect(map.schemaVersion).toBeTruthy();
    expect(edgesByKind(map, 'menuOpensView').length).toBeGreaterThanOrEqual(1);
    expect(hasEdge(map, { kind: 'menuOpensView', fromViewId: 'menu:ordersMenu', toViewId: 'Order.list' }))
      .toBeTruthy();

    const list = hasEdge(map, { kind: 'navigatesTo', fromViewId: 'Order.list', toViewId: 'Order.detail' });
    expect(list).toBeTruthy();
    expect(list!.confidence).toBe('derived');
    expect(list!.sourceKind).toBe('xml-action');

    const dialogCreate = map.edges.find(
      (e) =>
        e.kind === 'opensDialog' &&
        e.fromViewId === 'Order.list' &&
        e.toViewId === 'Order.detail' &&
        e.sourceKind === 'xml-action',
    );
    expect(dialogCreate).toBeTruthy();

    const javaExplicit = hasEdge(map, {
      kind: 'navigatesTo',
      fromViewId: 'NavJava.hub',
      toViewId: 'Order.list',
      confidence: 'explicit',
    });
    expect(javaExplicit).toBeTruthy();

    const javaDerived = hasEdge(map, {
      kind: 'navigatesTo',
      fromViewId: 'NavJava.hub',
      toViewId: 'Order.detail',
      confidence: 'derived',
    });
    expect(javaDerived).toBeTruthy();

    const javaDialog = hasEdge(map, {
      kind: 'opensDialog',
      fromViewId: 'NavJava.hub',
      toViewId: 'Order.detail',
    });
    expect(javaDialog).toBeTruthy();

    const dynamic = map.edges.find(
      (e) => e.fromViewId === 'NavJava.hub' && e.confidence === 'unknown' && e.targetExpression,
    );
    expect(dynamic).toBeTruthy();

    const declarativeButton = hasEdge(map, {
      kind: 'navigatesTo',
      fromViewId: 'Order.list',
      toViewId: 'Draft.detail',
    });
    expect(declarativeButton).toBeTruthy();

    for (const edge of map.edges) {
      for (const ev of edge.evidence) {
        assertPosixRepoRelative(ev.file);
        expect(ev.snippet.length).toBeGreaterThan(0);
      }
    }
  });

  it('lists unreachable view candidates excluding Login/Main entry screens', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const unreachableIds = map.unreachableViewCandidates.map((c) => c.viewId);

    expect(unreachableIds).toContain('NavJava.hub');
    expect(unreachableIds).not.toContain('user.picker');
    expect(unreachableIds).not.toContain('fixture.MainView');
    expect(unreachableIds).not.toContain('LoginView');
    expect(unreachableIds).not.toContain('Order.list');

    for (const cand of map.unreachableViewCandidates) {
      expect(cand.reason).toMatch(/candidate/i);
    }
  });

  it('renderUiNavigationMermaid is deterministic and documents edge kinds', async () => {
    const model = await scanProject(NAV_ROOT);
    const map = buildUiNavigationMap(NAV_ROOT, model);
    const a = renderUiNavigationMermaid(map);
    const b = renderUiNavigationMermaid(map);
    expect(a).toBe(b);
    expect(a).toContain('flowchart LR');
    expect(a).toMatch(/navigatesTo|opensDialog|menuOpensView/);
  });
});

describe('buildUiNavigationMap — menu → list → detail on composite e2e', () => {
  it('links menu item to list and derived detail from standard list actions', async () => {
    const root = path.join(FIXTURES, 'jmix-composite-e2e');
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-ui-nav-e2e-'));
    const listXmlPath = 'app-admin/src/main/resources/com/e2e/admin/view/ticket-list-view.xml';
    try {
      cpSync(root, dir, { recursive: true });
      const xmlFile = path.join(dir, listXmlPath);
      const xml = readFileSync(xmlFile, 'utf8').replace(
        '<layout/>',
        `<layout>
        <dataGrid id="ticketsTable" dataContainer="ticketsDc" width="100%">
            <actions>
                <action id="create" type="list_create"/>
                <action id="edit" type="list_edit"/>
            </actions>
        </dataGrid>
    </layout>`,
      );
      writeFileSync(xmlFile, xml, 'utf8');

      const model = await scanProject(dir);
      const map = buildUiNavigationMap(dir, model);
      expect(hasEdge(map, { kind: 'menuOpensView', fromViewId: 'menu:tickets', toViewId: 'Ticket.list' }))
        .toBeTruthy();
      expect(hasEdge(map, { kind: 'navigatesTo', fromViewId: 'Ticket.list', toViewId: 'Ticket.detail' }))
        .toBeTruthy();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('buildUiNavigationMap — .cursorignore', () => {
  it('drops edges whose evidence lives only in ignored paths', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-ui-nav-ignore-'));
    try {
      cpSync(NAV_ROOT, dir, { recursive: true });
      writeFileSync(path.join(dir, '.cursorignore'), 'NavFromJavaView.java\n', 'utf8');

      const rules = loadCursorIgnoreRules(dir);
      expect(rules).toBeTruthy();
      expect(isPathIgnored('core/src/main/java/com/fixture/view/NavFromJavaView.java', rules!)).toBe(
        true,
      );

      const model = await scanProject(dir);
      const withIgnore = buildUiNavigationMap(dir, model, { respectCursorIgnore: true });
      const without = buildUiNavigationMap(dir, model, { respectCursorIgnore: false });

      const javaEdgesIgnored = withIgnore.edges.filter((e) => e.fromViewId === 'NavJava.hub');
      const javaEdgesFull = without.edges.filter((e) => e.fromViewId === 'NavJava.hub');
      expect(javaEdgesFull.length).toBeGreaterThan(0);
      expect(javaEdgesIgnored.length).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parseCursorIgnoreContent respects negation', () => {
    const rules = parseCursorIgnoreContent('*.secret\n!important.java');
    expect(isPathIgnored('x.secret', rules)).toBe(true);
    expect(isPathIgnored('important.java', rules)).toBe(false);
  });
});