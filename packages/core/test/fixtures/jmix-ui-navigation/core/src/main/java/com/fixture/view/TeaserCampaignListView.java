package com.fixture.view;

import com.fixture.entity.TeaserCampaign;
import io.jmix.flowui.view.LookupComponent;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("TeaserCampaign.list")
@ViewDescriptor("teaser-campaign-list-view.xml")
@LookupComponent("campaignsTable")
public class TeaserCampaignListView extends StandardListView<TeaserCampaign> {
}