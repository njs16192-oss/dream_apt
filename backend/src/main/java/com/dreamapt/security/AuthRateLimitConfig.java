package com.dreamapt.security;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import io.github.bucket4j.TimeMeter;

/** 횟수 제한 빈 (ADR 012 ⑧). 웹 앱에서만 쓴다 (AuthController와 같다) */
@ConditionalOnWebApplication
@Configuration(proxyBeanMethods = false)
public class AuthRateLimitConfig {

    @Bean
    AuthRateLimiter authRateLimiter(AuthRateLimitProperties properties) {
        return new AuthRateLimiter(properties, TimeMeter.SYSTEM_NANOTIME);
    }
}
