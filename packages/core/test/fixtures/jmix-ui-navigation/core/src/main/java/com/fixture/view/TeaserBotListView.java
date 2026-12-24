package com.fixture.view;

import com.fixture.entity.TeaserBot;
import io.jmix.flowui.view.LookupComponent;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("TeaserBot.list")
@ViewDescriptor("teaser-bot-list-view.xml")
@LookupComponent("teaserBotsTable")
public class TeaserBotListView extends StandardListView<TeaserBot> {
}