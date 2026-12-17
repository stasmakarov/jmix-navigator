package com.props.view;

import com.props.entity.props_Order;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("props_Order.list")
@ViewDescriptor("props-order-list-view.xml")
public class props_OrderListView extends StandardListView<props_Order> {
}