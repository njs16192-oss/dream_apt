package com.dreamapt.target;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.dreamapt.common.ApiExceptionHandler;
import com.dreamapt.member.LoginMember;
import com.dreamapt.member.MemberRole;
import com.dreamapt.security.SecurityConfig;
import com.dreamapt.simulator.PriceEstimate;

/** 계산은 TargetGapTest·TargetServiceIntegrationTest에서 본다. 여기서는 인증과 응답 모양만 본다 */
@WebMvcTest({ TargetController.class, ApiExceptionHandler.class })
@Import(SecurityConfig.class)
class TargetControllerTest {

    private static final long MEMBER_ID = 7L;
    private static final String URL = "/api/me/targets";

    @Autowired
    MockMvc mockMvc;

    @MockitoBean
    TargetService service;

    @Test
    void 세션의_회원_id로_비교하고_음수와_null을_그대로_준다() throws Exception {
        PriceEstimate estimate = new PriceEstimate(200_000, 6, 3, false, true);
        given(service.compare(MEMBER_ID)).willReturn(new TargetComparison(LocalDate.of(2026, 10, 25),
                YearMonth.of(2026, 9), new TargetHome("11710-8865", "헬리오시티", "송파구", 85, estimate),
                List.of(new TargetItem("11710-6266", "파크리오", "송파구", 60, estimate, -10_000, -30_000, 20_000),
                        new TargetItem("11680-1", "래미안", "강남구", null, null, null, null, null))));

        assertThat(body()).isEqualTo("""
                {"baseDate":"2026-10-25","provisionalFrom":"2026-09",\
                "home":{"aptSeq":"11710-8865","name":"헬리오시티","sggName":"송파구","areaGroup":85,\
                "estimate":{"amount":200000,"months":6,"count":3,"fewTrades":false,"provisional":true}},\
                "targets":[{"aptSeq":"11710-6266","name":"파크리오","sggName":"송파구","areaGroup":60,\
                "estimate":{"amount":200000,"months":6,"count":3,"fewTrades":false,"provisional":true},\
                "gap":-10000,"yearAgoGap":-30000,"gapChange":20000},\
                {"aptSeq":"11680-1","name":"래미안","sggName":"강남구","areaGroup":null,\
                "estimate":null,"gap":null,"yearAgoGap":null,"gapChange":null}]}""");
    }

    @Test
    void 저장한_것이_없으면_home은_null이고_targets는_빈_배열이다() throws Exception {
        given(service.compare(MEMBER_ID)).willReturn(
                new TargetComparison(LocalDate.of(2026, 10, 25), YearMonth.of(2026, 9), null, List.of()));

        assertThat(body()).isEqualTo(
                "{\"baseDate\":\"2026-10-25\",\"provisionalFrom\":\"2026-09\",\"home\":null,\"targets\":[]}");
    }

    @Test
    void 로그인하지_않으면_ProblemDetail_401이고_서비스를_부르지_않는다() throws Exception {
        mockMvc.perform(get(URL))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON));
        verifyNoInteractions(service);
    }

    private String body() throws Exception {
        return mockMvc.perform(get(URL).with(loggedIn())).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private static RequestPostProcessor loggedIn() {
        LoginMember member = new LoginMember(MEMBER_ID, "me@example.com", MemberRole.USER, null);
        return authentication(UsernamePasswordAuthenticationToken.authenticated(member, null, member.getAuthorities()));
    }
}
