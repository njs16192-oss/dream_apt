package com.dreamapt.security;

import java.util.Locale;
import java.util.concurrent.TimeUnit;

import com.dreamapt.common.TooManyRequestsException;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;

import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import io.github.bucket4j.EstimationProbe;
import io.github.bucket4j.TimeMeter;

/**
 * 로그인·가입 횟수 제한 (ADR 012 ⑧). AuthController가 부른다.
 * <p>
 * 토큰 버킷: 버킷마다 토큰이 capacity개 있고 요청 하나가 1개를 쓴다. 비면 거절하고, 토큰은 period/capacity마다
 * 1개씩 다시 찬다(refillGreedy). 그래서 막힌 사람도 period 전체가 아니라 다음 1개가 찰 때까지만 기다린다.
 * <p>
 * 버킷은 메모리(Caffeine)에 키(IP, 이메일)별로 둔다. 재시작하면 0이고 백엔드가 여러 개면 각자 센다 (ADR 012 3절).
 * 기간 동안 쓰이지 않은 버킷은 이미 가득 찬 상태라서 지워도 결과가 같으므로 expireAfterAccess = period로 지운다.
 */
public class AuthRateLimiter {

    /** 종류별 최대 키 수. 넘으면 오래 안 쓴 키부터 지운다 (메모리 상한) */
    private static final long MAX_KEYS = 100_000;

    private final AuthRateLimitProperties properties;
    private final TimeMeter timeMeter;

    private final Cache<String, Bucket> loginIpBuckets;
    private final Cache<String, Bucket> loginEmailBuckets;
    private final Cache<String, Bucket> signupIpBuckets;

    /** @param timeMeter 버킷이 쓰는 시계. 운영은 {@link TimeMeter#SYSTEM_NANOTIME}, 테스트는 직접 움직이는 시계 */
    public AuthRateLimiter(AuthRateLimitProperties properties, TimeMeter timeMeter) {
        this.properties = properties;
        this.timeMeter = timeMeter;
        this.loginIpBuckets = newCache(properties.loginIp());
        this.loginEmailBuckets = newCache(properties.loginEmail());
        this.signupIpBuckets = newCache(properties.signupIp());
    }

    /**
     * 로그인 시도 전에 부른다. IP 버킷에서 1개를 쓰고, 이메일 버킷에 남은 실패 횟수가 있는지 본다(쓰지 않는다).
     * 어느 쪽이든 막히면 {@link TooManyRequestsException}. 둘 다 막히면 Retry-After는 둘 중 긴 쪽이다
     * (짧은 쪽만큼 기다렸다 다시 하면 또 막히므로).
     * <p>
     * 쓸 수 있는 것: {@link #loginIpBucket}, {@link #loginEmailBucket},
     * {@link Bucket#tryConsumeAndReturnRemaining}, {@link Bucket#estimateAbilityToConsume},
     * {@link #retryAfterSeconds}
     */
    public void checkLogin(String ip, String email) {
        // ① IP: 토큰을 실제로 쓴다
        ConsumptionProbe ipProbe = loginIpBucket(ip).tryConsumeAndReturnRemaining(1);
        // ② 이메일: 쓰지 않고 확인만
        EstimationProbe emailProbe = loginEmailBucket(email).estimateAbilityToConsume(1);

        // ③ 둘 다 괜찮으면 통과
        if (ipProbe.isConsumed() && emailProbe.canBeConsumed()) {
            return;
        }

        // ④ 막힌 쪽만 골라 긴 대기 시간을 구한다
        long waitNanos = 0;
        if (!ipProbe.isConsumed()) {
            waitNanos = Math.max(waitNanos, ipProbe.getNanosToWaitForRefill());
        }
        if (!emailProbe.canBeConsumed()) {
            waitNanos = Math.max(waitNanos, emailProbe.getNanosToWaitForRefill());
        }
        long seconds = retryAfterSeconds(waitNanos);
        throw new TooManyRequestsException(seconds);
    }

    /** 인증에 실패했을 때. 이메일 버킷에서 1개를 쓴다 (이미 비었으면 그대로) */
    public void loginFailed(String email) {
        loginEmailBucket(email).tryConsume(1);
    }

    /** 인증에 성공했을 때. 그 이메일의 실패 카운트를 초기화한다 */
    public void loginSucceeded(String email) {
        loginEmailBuckets.invalidate(normalizeEmail(email));
    }

    /** 가입 시도 전에 부른다. IP 버킷에서 1개를 쓰고, 비었으면 {@link TooManyRequestsException} */
    public void checkSignup(String ip) {
        ConsumptionProbe probe = signupIpBuckets.get(ip, key -> newBucket(properties.signupIp()))
                .tryConsumeAndReturnRemaining(1);
        if (!probe.isConsumed()) {
            throw new TooManyRequestsException(retryAfterSeconds(probe.getNanosToWaitForRefill()));
        }
    }

    Bucket loginIpBucket(String ip) {
        return loginIpBuckets.get(ip, key -> newBucket(properties.loginIp()));
    }

    /** 이메일은 로그인(LoginConfig)과 같은 규칙으로 정리해서 센다. A@x.com과 a@x.com은 같은 카운트다 */
    Bucket loginEmailBucket(String email) {
        return loginEmailBuckets.get(normalizeEmail(email), key -> newBucket(properties.loginEmail()));
    }

    /** 다음 1개가 찰 때까지의 나노초를 Retry-After 초로 바꾼다. 올림하고 최소 1초 */
    static long retryAfterSeconds(long nanosToWait) {
        return Math.max(1, (nanosToWait + TimeUnit.SECONDS.toNanos(1) - 1) / TimeUnit.SECONDS.toNanos(1));
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private Bucket newBucket(AuthRateLimitProperties.Limit limit) {
        return Bucket.builder()
                .addLimit(bandwidth -> bandwidth.capacity(limit.capacity())
                        .refillGreedy(limit.capacity(), limit.period()))
                .withCustomTimePrecision(timeMeter)
                .build();
    }

    private static Cache<String, Bucket> newCache(AuthRateLimitProperties.Limit limit) {
        return Caffeine.newBuilder()
                .expireAfterAccess(limit.period())
                .maximumSize(MAX_KEYS)
                .build();
    }
}
