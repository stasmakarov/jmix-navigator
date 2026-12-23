package com.mm3a.primary.app;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication(scanBasePackages = { "com.mm3a" })
public class Mm3aPrimaryApplication {

    public static void main(String[] args) {
        SpringApplication.run(Mm3aPrimaryApplication.class, args);
    }
}