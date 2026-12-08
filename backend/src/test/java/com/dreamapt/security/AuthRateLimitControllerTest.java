package com.dreamapt.security;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.dreamapt.common.ApiExceptionHandler;
import com.dreamapt.member.AuthController;
import com.dreamapt.member.LoginMember;
import com.dreamapt.member.Member;
import com.dreamapt.member.MemberRole;
import com.dreamapt.member.SignupService;
import com.dreamapt.support.ManualTimeMeter;

/**
 * 로그인·가입 횟수 제한을 HTTP로 검사한다 (ADR 012 ⑧). 한도는 AuthRateLimiterTest.ADR_LIMITS(ADR 숫자 그대로)다.
 * <p>
 * 인증은 mock이다: 비밀번호가 {@link #CORRECT}면 성공, 아니면 실패. 버킷은 테스트 메서드 사이에 남으므로(컨텍스트 공유)
 * 테스트마다 IP와 이메일을 새로 만든다. 시간은 ManualTimeMeter로 움직인다.
 */
@WebMvcTest({ AuthController.class, ApiExceptionHandler.class })
@Import(SecurityConfig.class)
class AuthRateLimitControllerTest {

    static final String CORRECT = "correct-password";
    static final String WRONG = "wrong-password";

    @TestConfiguration(proxyBeanMethods = false)
    static class LimiterConfig {

        @Bean
        ManualTimeMeter manualTimeMeter() {
            return new ManualTimeMeter();
        }

        @Bean
        AuthRateLimiter authRateLimiter(ManualTimeMeter timeMeter) {
            return new AuthRateLimiter(AuthRateLimiterTest.ADR_LIMITS, timeMeter);
        }
    }

    @Autowired
    MockMvc mockMvc;

    @Autowired
    ManualTimeMeter time;

    @MockitoBean
    SignupService signupService;

    @MockitoBean
    AuthenticationManager authenticationManager;

    String ip;
    String email;
    int ipSeq;

    @BeforeEach
    void setUp() {
        String id = UUID.randomUUID().toString();
        ip = "ip-" + id;
        email = "user-" + id + "@example.com";

        given(authenticationManager.authenticate(any())).willAnswer(invocation -> {
            Authentication request = invocation.getArgument(0);
            if (!CORRECT.equals(request.getCredentials())) {
                throw new BadCredentialsException("Bad credentials");
            }
            LoginMember member = new LoginMember(1L, request.getName(), MemberRole.USER, null);
            return UsernamePasswordAuthenticationToken.authenticated(member, null, member.getAuthorities());
        });

        Member member = Member.create("a@b.com", "{bcrypt}$2a$10$hash");
        ReflectionTestUtils.setField(member, "id", 1L);
        given(signupService.signup(anyString(), anyString())).willReturn(member);
    }

    @Test
    void 같은_IP_로그인_11번째는_429_ProblemDetail과_Retry_After() throws Exception {
        for (int i = 0; i < 10; i++) {
            login(ip, i + email, WRONG).andExpect(status().isUnauthorized());
        }

        login(ip, "other-" + email, CORRECT)
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, "6"))
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.detail").value("요청이 너무 많습니다. 6초 뒤에 다시 시도해 주세요"))
                .andExpect(jsonPath("$.instance").value("/api/auth/login"));
    }

    @Test
    void 같은_이메일로_5번_실패하면_6번째는_맞는_비밀번호여도_429이고_인증하지_않는다() throws Exception {
        for (int i = 0; i < 5; i++) {
            login(nextIp(), email, WRONG).andExpect(status().isUnauthorized());
        }

        login(nextIp(), email, CORRECT)
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, "180"));
        // 막힌 요청은 비밀번호 해시 비교까지 가지 않는다
        verify(authenticationManager, times(5)).authenticate(any());
    }

    @Test
    void 실패_4번_뒤_성공하면_초기화되어_다시_실패_5번까지_401이다() throws Exception {
        for (int i = 0; i < 4; i++) {
            login(nextIp(), email, WRONG).andExpect(status().isUnauthorized());
        }
        login(nextIp(), email, CORRECT).andExpect(status().isOk());

        for (int i = 0; i < 5; i++) {
            login(nextIp(), email, WRONG).andExpect(status().isUnauthorized());
        }
        login(nextIp(), email, CORRECT).andExpect(status().isTooManyRequests());
    }

    @Test
    void 대소문자가_다른_이메일은_같은_카운트다() throws Exception {
        String upper = email.toUpperCase();
        for (int i = 0; i < 3; i++) {
            login(nextIp(), upper, WRONG).andExpect(status().isUnauthorized());
        }
        for (int i = 0; i < 2; i++) {
            login(nextIp(), email, WRONG).andExpect(status().isUnauthorized());
        }

        login(nextIp(), "User-" + email.substring("user-".length()), CORRECT)
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void 같은_IP_가입_6번째는_429와_Retry_After() throws Exception {
        for (int i = 0; i < 5; i++) {
            signup(ip, i + email).andExpect(status().isCreated());
        }

        signup(ip, "other-" + email)
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, "720"))
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.instance").value("/api/auth/signup"));
        // 다른 IP는 막히지 않는다
        signup(nextIp(), "other-" + email).andExpect(status().isCreated());
    }

    @Test
    void 시간이_지나면_다시_허용된다() throws Exception {
        for (int i = 0; i < 5; i++) {
            login(nextIp(), email, WRONG).andExpect(status().isUnauthorized());
        }
        login(nextIp(), email, CORRECT).andExpect(status().isTooManyRequests());

        time.advance(Duration.ofMinutes(3));

        login(nextIp(), email, CORRECT).andExpect(status().isOk());
    }

    private ResultActions login(String remoteAddr, String email, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/login").with(csrf())
                .with(request -> {
                    request.setRemoteAddr(remoteAddr);
                    return request;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"));
    }

    private ResultActions signup(String remoteAddr, String email) throws Exception {
        return mockMvc.perform(post("/api/auth/signup").with(csrf())
                .with(request -> {
                    request.setRemoteAddr(remoteAddr);
                    return request;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"password123\"}"));
    }

    private String nextIp() {
        return ip + "-" + (++ipSeq);
    }
}
