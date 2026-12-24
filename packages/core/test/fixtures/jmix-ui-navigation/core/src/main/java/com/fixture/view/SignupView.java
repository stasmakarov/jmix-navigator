package com.fixture.view;

import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@Route("signup")
@ViewController("Signup.view")
@ViewDescriptor("signup-view.xml")
public class SignupView extends StandardView {
}