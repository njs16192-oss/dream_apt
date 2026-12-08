package com.dreamapt.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.dreamapt.common.TooManyRequestsException;
import com.dreamapt.security.AuthRateLimitProperties.Limit;
import com.dreamapt.support.ManualTimeMeter;

/**
 * ADR 012 ⑧의 한도 그대로 검사한다. 시간은 ManualTimeMeter로 움직인다.
 * refillGreedy라 다 쓴 뒤에는 로그인 IP 6초(1분/10), 로그인 이메일 3분(15분/5), 가입 12분(1시간/5)마다 1회씩 찬다.
 */
class AuthRateLimiterTest {

    /** ADR 012 ⑧ 표. 테스트용 application.properties의 큰 한도와 관계없이 여기서 직접 만든다 */
    static final AuthRateLimitProperties ADR_LIMITS = new AuthRateLimitProperties(
            new Limit(10, Duration.ofMinutes(1)),
            new Limit(5, Duration.ofMinutes(15)),
            new Limit(5, Duration.ofHours(1)));

    static final String EMAIL = "user@example.com";

    ManualTimeMeter time;
    AuthRateLimiter limiter;
    int ipSeq;

    @BeforeEach
    void setUp() {
        time = new ManualTimeMeter();
        limiter = new AuthRateLimiter(ADR_LIMITS, time);
    }

    @Test
    void 같은_IP_로그인은_10번까지_되고_11번째는_6초_뒤에_다시_하라고_막는다() {
        String ip = "10.0.0.1";
        for (int i = 0; i < 10; i++) {
            limiter.checkLogin(ip, "user" + i + "@example.com");
        }

        assertRetryAfter(() -> limiter.checkLogin(ip, "other@example.com"), 6);
    }

    @Test
    void IP_한도는_성공도_센다() {
        String ip = "10.0.0.1";
        for (int i = 0; i < 10; i++) {
            limiter.checkLogin(ip, EMAIL);
            limiter.loginSucceeded(EMAIL);
        }

        assertRetryAfter(() -> limiter.checkLogin(ip, EMAIL), 6);
    }

    @Test
    void IP_한도는_6초가_지나면_1번_풀린다() {
        String ip = "10.0.0.1";
        for (int i = 0; i < 10; i++) {
            limiter.checkLogin(ip, "user" + i + "@example.com");
        }

        time.advance(Duration.ofSeconds(6));

        assertThatCode(() -> limiter.checkLogin(ip, "other@example.com")).doesNotThrowAnyException();
        assertRetryAfter(() -> limiter.checkLogin(ip, "other@example.com"), 6);
    }

    @Test
    void 같은_이메일로_5번_실패하면_다른_IP에서도_3분_동안_막힌다() {
        failLogin(EMAIL, 5);

        assertRetryAfter(() -> limiter.checkLogin(nextIp(), EMAIL), 180);
    }

    @Test
    void 이메일_실패는_4번까지는_막지_않는다() {
        failLogin(EMAIL, 4);

        assertThatCode(() -> limiter.checkLogin(nextIp(), EMAIL)).doesNotThrowAnyException();
    }

    @Test
    void 이메일_한도는_3분이_지나면_1번_풀린다() {
        failLogin(EMAIL, 5);

        time.advance(Duration.ofMinutes(3));
        failLogin(EMAIL, 1);

        assertRetryAfter(() -> limiter.checkLogin(nextIp(), EMAIL), 180);
    }

    @Test
    void 실패_4번_뒤_성공하면_초기화되어_다시_5번_실패할_수_있다() {
        failLogin(EMAIL, 4);
        limiter.checkLogin(nextIp(), EMAIL);
        limiter.loginSucceeded(EMAIL);

        failLogin(EMAIL, 5);

        assertRetryAfter(() -> limiter.checkLogin(nextIp(), EMAIL), 180);
    }

    @Test
    void 대소문자와_앞뒤_공백만_다른_이메일은_같은_카운트다() {
        failLogin(" User@Example.COM ", 3);
        failLogin("user@example.com", 2);

        assertRetryAfter(() -> limiter.checkLogin(nextIp(), "USER@EXAMPLE.COM"), 180);
    }

    @Test
    void 대소문자가_다른_이메일로_성공해도_초기화된다() {
        failLogin(EMAIL, 4);
        limiter.loginSucceeded("User@Example.com");

        failLogin(EMAIL, 4);

        assertThatCode(() -> limiter.checkLogin(nextIp(), EMAIL)).doesNotThrowAnyException();
    }

    @Test
    void IP와_이메일이_둘_다_막히면_Retry_After는_긴_쪽인_이메일의_3분이다() {
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        String ip = "10.0.0.1";
        exhaustLoginIp(ip);

        // IP는 6초, 이메일은 180초 뒤에 풀린다
        assertRetryAfter(() -> limiter.checkLogin(ip, EMAIL), 180);
    }

    @Test
    void IP와_이메일이_둘_다_막히면_Retry_After는_긴_쪽인_IP의_6초다() {
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        limiter.loginFailed(EMAIL);
        // 이메일은 1초 뒤에 풀리는 상태로 만든다
        time.advance(Duration.ofSeconds(179));
        String ip = "10.0.0.1";
        exhaustLoginIp(ip);

        // IP는 6초, 이메일은 1초 뒤에 풀린다
        assertRetryAfter(() -> limiter.checkLogin(ip, EMAIL), 6);
    }

    @Test
    void 같은_IP_가입은_5번까지_되고_6번째는_12분_뒤에_다시_하라고_막는다() {
        String ip = "10.0.0.1";
        for (int i = 0; i < 5; i++) {
            limiter.checkSignup(ip);
        }

        assertRetryAfter(() -> limiter.checkSignup(ip), 720);
        assertThatCode(() -> limiter.checkSignup("10.0.0.2")).doesNotThrowAnyException();
    }

    @Test
    void 가입_한도는_12분이_지나면_1번_풀린다() {
        String ip = "10.0.0.1";
        for (int i = 0; i < 5; i++) {
            limiter.checkSignup(ip);
        }

        time.advance(Duration.ofMinutes(12));

        assertThatCode(() -> limiter.checkSignup(ip)).doesNotThrowAnyException();
        assertRetryAfter(() -> limiter.checkSignup(ip), 720);
    }

    @Test
    void Retry_After는_초_단위로_올림하고_최소_1초다() {
        assertThat(AuthRateLimiter.retryAfterSeconds(0)).isEqualTo(1);
        assertThat(AuthRateLimiter.retryAfterSeconds(1)).isEqualTo(1);
        assertThat(AuthRateLimiter.retryAfterSeconds(1_000_000_000)).isEqualTo(1);
        assertThat(AuthRateLimiter.retryAfterSeconds(1_000_000_001)).isEqualTo(2);
    }

    /** 로그인 실패 n번. IP 한도에 걸리지 않게 매번 다른 IP에서 시도한다 */
    private void failLogin(String email, int times) {
        for (int i = 0; i < times; i++) {
            limiter.checkLogin(nextIp(), email);
            limiter.loginFailed(email);
        }
    }

    /** 다른 이메일로 IP 버킷 10개를 다 쓴다 */
    private void exhaustLoginIp(String ip) {
        for (int i = 0; i < 10; i++) {
            limiter.checkLogin(ip, "other" + i + "@example.com");
        }
    }

    private String nextIp() {
        return "192.168.0." + (++ipSeq);
    }

    private static void assertRetryAfter(ThrowingCallable call, long expectedSeconds) {
        assertThatThrownBy(call).isInstanceOfSatisfying(TooManyRequestsException.class,
                e -> assertThat(e.getRetryAfterSeconds()).isEqualTo(expectedSeconds));
    }
}
