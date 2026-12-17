package com.fixture.view;

import com.fixture.entity.Order;
import io.jmix.flowui.view.PrimaryDetailView;
import io.jmix.flowui.view.StandardDetailView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController(id = "Order.detail")
@ViewDescriptor("sub/order-detail-view.xml")
@PrimaryDetailView(Order.class)
public class OrderDetailView extends StandardDetailView<Order> {
}