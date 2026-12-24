package com.fixture.view;

import com.fixture.entity.Answer;
import io.jmix.flowui.view.PrimaryDetailView;
import io.jmix.flowui.view.StandardDetailView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("Answer.detail")
@ViewDescriptor("answer-detail-view.xml")
@PrimaryDetailView(Answer.class)
public class AnswerDetailView extends StandardDetailView<Answer> {
}