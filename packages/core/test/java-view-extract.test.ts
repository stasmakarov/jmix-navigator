import { describe, expect, it } from 'vitest';

import { extractJavaFileFacts } from '../src/scanner/java/extract-file-facts.js';

const MODULE = 'module:core';

describe('extractViewFromClassDeclaration', () => {
  it('extracts view id, descriptor, route, and entity hint from generics', () => {
    const source = `
package com.acme.view;

import com.acme.entity.Order;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@Route(value = "orders", layout = MainView.class)
@ViewController(id = "Order.list")
@ViewDescriptor("order-list-view.xml")
public class OrderListView extends StandardListView<Order> {
}
`;
    const facts = extractJavaFileFacts(source, 'src/main/java/com/acme/view/OrderListView.java', MODULE);
    expect(facts.views).toHaveLength(1);
    const view = facts.views[0];
    expect(view.viewId).toBe('Order.list');
    expect(view.controllerFqn).toBe('com.acme.view.OrderListView');
    expect(view.controllerClassName).toBe('OrderListView');
    expect(view.descriptorPath).toBe('order-list-view.xml');
    expect(view.route).toBe('orders');
    expect(view.routeLayoutFqn).toBe('com.acme.view.MainView');
    expect(view.entityHintFqn).toBe('com.acme.entity.Order');
    expect(view.provenance.line).toBeGreaterThan(0);
  });

  it('reads @ViewDescriptor(path = "...")', () => {
    const source = `
package com.fixture.view;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("fixture.MainView")
@ViewDescriptor(path = "main-view.xml")
public class MainView {}
`;
    const facts = extractJavaFileFacts(
      source,
      'src/main/java/com/fixture/view/MainView.java',
      MODULE,
    );
    expect(facts.views[0]?.descriptorPath).toBe('main-view.xml');
    expect(facts.views[0]?.viewId).toBe('fixture.MainView');
  });

  it('supports @ViewDescriptor with subdirectory path', () => {
    const source = `
package com.acme.view;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;
import io.jmix.flowui.view.StandardDetailView;

@ViewController("Order.detail")
@ViewDescriptor("sub/detail.xml")
public class OrderDetailView extends StandardDetailView<Order> {}
`;
    const facts = extractJavaFileFacts(source, 'src/main/java/com/acme/view/OrderDetailView.java', MODULE);
    expect(facts.views[0]?.descriptorPath).toBe('sub/detail.xml');
  });
});