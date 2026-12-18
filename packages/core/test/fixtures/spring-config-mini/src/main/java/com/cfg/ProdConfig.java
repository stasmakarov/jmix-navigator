package com.cfg;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

@Configuration
public class ProdConfig {

    @Bean
    @Profile("prod")
    public String prodOnlyBean() {
        return "prod";
    }

    @Bean
    @Profile("dev & !prod")
    public String devNotProdBean() {
        return "devOnly";
    }
}