package com.fixture.view;

import com.fixture.entity.Question;
import io.jmix.flowui.view.PrimaryDetailView;
import io.jmix.flowui.view.StandardDetailView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("Question.detail")
@ViewDescriptor("question-detail-view.xml")
@PrimaryDetailView(Question.class)
public class QuestionDetailView extends StandardDetailView<Question> {
}