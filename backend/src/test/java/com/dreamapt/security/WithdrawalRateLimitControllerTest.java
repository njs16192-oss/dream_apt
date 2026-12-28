package com.dreamapt.security;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.dreamapt.common.ApiExceptionHandler;
import com.dreamapt.member.LoginMember;
import com.dreamapt.member.MeController;
import com.dreamapt.member.MemberRole;
import com.dreamapt.member.WithdrawalService;
import com.dreamapt.member.WrongPasswordException;
import com.dreamapt.support.ManualTimeMeter;

/**
 * 탈퇴의 비밀번호 확인도 로그인과 같은 한도(ADR 012 ⑧)로 막는지 HTTP로 검사한다.
 * 비밀번호 확인은 mock이다: {@link #CORRECT}가 아니면 틀린 것으로 본다. 테스트마다 IP와 이메일을 새로 만든다.
 */
@WebMvcTest({ MeController.class, ApiExceptionHandler.class })
@Import(SecurityConfig.class)
class WithdrawalRateLimitControllerTest {

    static final String CORRECT = "correct-password";
    static final String WRONG = "wrong-password";

    @TestConfiguration(proxyBeanMethods = false)
    static class LimiterConfig {

        @Bean
        AuthRateLimiter authRateLimiter() {
            return new AuthRateLimiter(AuthRateLimiterTest.ADR_LIMITS, new ManualTimeMeter());
        }
    }

    @Autowired
    MockMvc mockMvc;

    @MockitoBean
    WithdrawalService withdrawalService;

    String id;
    int ipSeq;

    @BeforeEach
    void setUp() {
        id = UUID.randomUUID().toString();
        willAnswer(invocation -> {
            if (!CORRECT.equals(invocation.getArgument(1))) {
                throw new WrongPasswordException();
            }
            return null;
        }).given(withdrawalService).withdraw(anyLong(), anyString());
    }

    @Test
    void 비밀번호를_5번_틀리면_6번째는_맞아도_429이고_확인하지_않는다() throws Exception {
        for (int i = 0; i < 5; i++) {
            withdraw(nextIp(), WRONG).andExpect(status().isBadRequest());
        }

        withdraw(nextIp(), CORRECT)
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, "180"))
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.instance").value("/api/me/withdrawal"));
        verify(withdrawalService, times(5)).withdraw(anyLong(), anyString());
    }

    @Test
    void 맞으면_실패_횟수를_초기화한다() throws Exception {
        for (int i = 0; i < 4; i++) {
            withdraw(nextIp(), WRONG).andExpect(status().isBadRequest());
        }
        withdraw(nextIp(), CORRECT).andExpect(status().isNoContent());

        // 초기화되지 않았다면 두 번째부터 429다
        for (int i = 0; i < 5; i++) {
            withdraw(nextIp(), WRONG).andExpect(status().isBadRequest());
        }
    }

    private ResultActions withdraw(String remoteAddr, String password) throws Exception {
        LoginMember member = new LoginMember(1L, "user-" + id + "@example.com", MemberRole.USER, null);
        return mockMvc.perform(post("/api/me/withdrawal").with(csrf()).with(user(member))
                .with(request -> {
                    request.setRemoteAddr(remoteAddr);
                    return request;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"" + password + "\"}"));
    }

    private String nextIp() {
        return "ip-" + id + "-" + (++ipSeq);
    }
}
