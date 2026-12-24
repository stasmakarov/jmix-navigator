package com.fixture.view;

import com.fixture.entity.TeaserBot;
import io.jmix.flowui.view.PrimaryDetailView;
import io.jmix.flowui.view.StandardDetailView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("TeaserBot.detail")
@ViewDescriptor("teaser-bot-detail-view.xml")
@PrimaryDetailView(TeaserBot.class)
public class TeaserBotDetailView extends StandardDetailView<TeaserBot> {
}