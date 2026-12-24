package com.fixture.view;

import io.jmix.flowui.view.LookupComponent;
import io.jmix.flowui.view.StandardView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("user.picker")
@ViewDescriptor("user-picker-view.xml")
@LookupComponent("usersDc")
public class UserPickerView extends StandardView {}