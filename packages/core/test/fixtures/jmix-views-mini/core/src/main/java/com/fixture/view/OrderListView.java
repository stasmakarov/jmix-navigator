package com.fixture.view;

import com.fixture.entity.Order;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.DialogMode;
import io.jmix.flowui.view.LookupComponent;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@Route(value = "orders", layout = MainView.class)
@ViewController("Order.list")
@ViewDescriptor("order-list-view.xml")
@LookupComponent("ordersTable")
@DialogMode(width = "64em")
public class OrderListView extends StandardListView<Order> {
}