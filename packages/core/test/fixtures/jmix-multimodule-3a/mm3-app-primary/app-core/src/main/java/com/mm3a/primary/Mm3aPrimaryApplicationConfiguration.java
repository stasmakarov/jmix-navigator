package com.mm3a.primary;

import com.mm3a.addon.Mm3aAddonCoreConfiguration;
import io.jmix.core.annotation.JmixModule;
import org.springframework.context.annotation.Configuration;

@JmixModule(dependsOn = { Mm3aAddonCoreConfiguration.class })
@Configuration
public class Mm3aPrimaryApplicationConfiguration {
}