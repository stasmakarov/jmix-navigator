package com.fixture.view;

import com.fixture.entity.Draft;
import io.jmix.flowui.view.PrimaryDetailView;
import io.jmix.flowui.view.StandardDetailView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController(id = "Draft.detail")
@ViewDescriptor("draft-detail-view.xml")
@PrimaryDetailView(Draft.class)
public class DraftDetailView extends StandardDetailView<Draft> {}