package com.fixture.view;

import com.fixture.entity.TeaserCampaign;
import io.jmix.flowui.view.LookupComponent;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController("TeaserCampaign.lookup")
@ViewDescriptor("teaser-campaign-lookup-view.xml")
@LookupComponent("campaignsTable")
public class TeaserCampaignLookupView extends StandardListView<TeaserCampaign> {
}