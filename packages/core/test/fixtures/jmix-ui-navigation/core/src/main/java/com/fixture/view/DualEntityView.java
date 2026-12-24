package com.fixture.view;

import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@Route(value = "dual-entity", layout = MainView.class)
@ViewController("DualEntity.view")
@ViewDescriptor("dual-entity-view.xml")
public class DualEntityView extends StandardView {
}