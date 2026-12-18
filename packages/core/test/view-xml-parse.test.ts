import { describe, expect, it } from 'vitest';

import {
  isFlowUiFragmentDescriptorXml,
  parseViewDescriptorXml,
} from '../src/scanner/xml/parse-view-descriptor.js';

const FILE = 'src/main/resources/com/fixture/view/order-list-view.xml';

describe('parseViewDescriptorXml', () => {
  it('parses data containers with fetchPlan and provenance lines', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<view xmlns="http://jmix.io/schema/flowui/view" title="Orders">
    <data>
        <collection id="ordersDc"
                    class="com.fixture.entity.Order">
            <fetchPlan extends="_base"/>
        </collection>
    </data>
</view>`;
    const result = parseViewDescriptorXml(xml, FILE);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.descriptor.title).toBe('Orders');
    expect(result.descriptor.containers).toHaveLength(1);
    const c = result.descriptor.containers[0];
    expect(c.containerId).toBe('ordersDc');
    expect(c.containerKind).toBe('collection');
    expect(c.entityClassFqn).toBe('com.fixture.entity.Order');
    expect(c.fetchPlanName).toBe('_base');
    expect(c.provenance.line).toBeGreaterThan(3);
  });

  it('parses mainView root with data containers', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<mainView xmlns="http://jmix.io/schema/flowui/main-view" title="Main">
    <data>
        <collection id="ordersDc" class="com.fixture.entity.Order"/>
    </data>
</mainView>`;
    const result = parseViewDescriptorXml(xml, 'com/fixture/view/main-view.xml');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.descriptor.title).toBe('Main');
    expect(result.descriptor.containers[0]?.containerId).toBe('ordersDc');
  });

  it('accepts mainView with legacy flowui/view xmlns', () => {
    const xml = `<mainView xmlns="http://jmix.io/schema/flowui/view" title="Legacy">
  <data><collection id="ordersDc" class="com.fixture.entity.Order"/></data>
</mainView>`;
    const result = parseViewDescriptorXml(xml, 'main-view.xml');
    expect(result.ok).toBe(true);
  });

  it('accepts view without xmlns', () => {
    const xml = `<view title="No ns">
  <data><instance id="xDc" class="com.foo.Bar"/></data>
</view>`;
    const result = parseViewDescriptorXml(xml, FILE);
    expect(result.ok).toBe(true);
  });

  it('records parse-error for malformed XML', () => {
    const xml = `<view xmlns="http://jmix.io/schema/flowui/view"
    <data></view>`;
    const result = parseViewDescriptorXml(xml, 'broken.xml');
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.gaps[0]?.kind).toBe('parse-error');
  });

  it('rejects non-view root cleanly', () => {
    const result = parseViewDescriptorXml('<databaseChangeLog/>', 'changelog.xml');
    expect(result.ok).toBe(false);
  });

  it('detects Flow UI fragment descriptors separately from views', () => {
    const xml = `<fragment xmlns="http://jmix.io/schema/flowui/fragment"><layout/></fragment>`;
    expect(isFlowUiFragmentDescriptorXml(xml)).toBe(true);
  });
});