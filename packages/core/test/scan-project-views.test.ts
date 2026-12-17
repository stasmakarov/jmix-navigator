import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { scanProject } from '../src/index.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

describe('scanProject — Flow UI views', () => {
  it('scans jmix-views-mini fixture end-to-end', async () => {
    const root = path.join(FIXTURES, 'jmix-views-mini');
    const result = await scanProject(root);

    expect(result.gaps).toHaveLength(0);

    const main = result.views.find((v) => v.viewId === 'fixture.MainView');
    expect(main?.controllerFqn).toBe('com.fixture.view.MainView');
    expect(main?.descriptorPath).toBe('main-view.xml');
    expect(main?.descriptorFile).toBe(
      'core/src/main/resources/com/fixture/view/main-view.xml',
    );
    expect(main?.descriptorProvenance).toEqual({
      file: 'core/src/main/resources/com/fixture/view/main-view.xml',
      line: 3,
      confidence: 'explicit',
    });
    const mainDc = result.viewDataContainers.find(
      (c) => c.viewId === 'fixture.MainView' && c.containerId === 'ordersDc',
    );
    expect(mainDc?.entityFqn).toBe('com.fixture.entity.Order');

    const list = result.views.find((v) => v.viewId === 'Order.list');
    expect(list?.controllerFqn).toBe('com.fixture.view.OrderListView');
    expect(list?.descriptorFile).toBe(
      'core/src/main/resources/com/fixture/view/order-list-view.xml',
    );
    expect(list?.route).toBe('orders');
    expect(list?.entityHintFqn).toBe('com.fixture.entity.Order');

    const detail = result.views.find((v) => v.viewId === 'Order.detail');
    expect(detail?.descriptorFile).toBe(
      'core/src/main/resources/com/fixture/view/sub/order-detail-view.xml',
    );

    const ordersDc = result.viewDataContainers.find((c) => c.containerId === 'ordersDc');
    expect(ordersDc?.entityFqn).toBe('com.fixture.entity.Order');
    expect(ordersDc?.entityId).toBe('entity:com.fixture.entity.Order');

    const linesDc = result.viewDataContainers.find((c) => c.containerId === 'linesDc');
    expect(linesDc?.containerKind).toBe('collection-property');
    expect(linesDc?.property).toBe('lines');

    expect(result.views.some((v) => v.orphanDescriptor && v.descriptorFile?.includes('orphan'))).toBe(
      true,
    );

    expect(
      result.conflicts.some((c) => c.kind === 'duplicate-view-id' && c.symbol === 'Dup.shared'),
    ).toBe(true);
  });
});