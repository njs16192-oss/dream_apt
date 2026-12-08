package com.dreamapt.security;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 로그인·가입 횟수 제한 (ADR 012 ⑧). 기본값은 application.yml에 있다.
 *
 * @param loginIp    로그인 IP 기준. 성공·실패 모두 센다
 * @param loginEmail 로그인 이메일 기준. 실패만 센다. 성공하면 초기화
 * @param signupIp   가입 IP 기준
 */
@ConfigurationProperties("dreamapt.auth.rate-limit")
public record AuthRateLimitProperties(Limit loginIp, Limit loginEmail, Limit signupIp) {

    /** period 동안 capacity회. 다 쓰면 period/capacity마다 1회씩 다시 찬다 (refillGreedy) */
    public record Limit(int capacity, Duration period) {
    }
}
