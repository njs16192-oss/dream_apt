package com.dreamapt.home;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.lang.reflect.RecordComponent;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.dreamapt.common.ApiExceptionHandler;
import com.dreamapt.common.NotFoundException;
import com.dreamapt.member.LoginMember;
import com.dreamapt.member.MemberRole;
import com.dreamapt.security.SecurityConfig;

/** 저장 규칙은 MemberHomeServiceIntegrationTest에서 본다. 여기서는 인증·CSRF와 요청·응답 모양만 본다 */
@WebMvcTest({ MemberHomeController.class, ApiExceptionHandler.class })
@Import(SecurityConfig.class)
class MemberHomeControllerTest {

    private static final long MEMBER_ID = 7L;
    private static final String HELIO = "11710-8865";
    private static final String URL = "/api/me/home";

    @Autowired
    MockMvc mockMvc;

    @MockitoBean
    MemberHomeService service;

    @Test
    void 저장한_집을_준다() throws Exception {
        given(service.find(MEMBER_ID))
                .willReturn(Optional.of(new MemberHome(HELIO, "헬리오시티", "11710", "송파구", 85)));

        assertThat(getHome()).isEqualTo("""
                {"home":{"aptSeq":"11710-8865","name":"헬리오시티","sggCd":"11710","sggName":"송파구","areaGroup":85}}""");
    }

    @Test
    void 저장하지_않았으면_200이고_home이_null이다() throws Exception {
        given(service.find(MEMBER_ID)).willReturn(Optional.empty());

        assertThat(getHome()).isEqualTo("{\"home\":null}");
    }

    @Test
    void 저장하면_204이고_세션의_회원_id로_저장한다() throws Exception {
        save("{\"aptSeq\":\"11710-8865\",\"areaGroup\":85}").andExpect(status().isNoContent());

        verify(service).save(MEMBER_ID, HELIO, 85);
    }

    /** 현금·대출·직접 입력한 가격은 저장하지 않는다 (ADR 013 ⑤) */
    @Test
    void 저장_요청은_단지와_면적만_받고_금액은_무시한다() throws Exception {
        assertThat(Arrays.stream(MemberHomeRequest.class.getRecordComponents()).map(RecordComponent::getName))
                .containsExactly("aptSeq", "areaGroup");

        save("""
                {"aptSeq":"11710-8865","areaGroup":85,"cash":30000,"loan":20000,"fromLoan":10000,"fromPrice":200000}""")
                .andExpect(status().isNoContent());

        verify(service).save(MEMBER_ID, HELIO, 85);
    }

    @ParameterizedTest
    @ValueSource(strings = { "{\"aptSeq\":\"11710-8865\"}", "{\"areaGroup\":85}", "{\"aptSeq\":\" \",\"areaGroup\":85}",
            "{\"aptSeq\":\"11710-8865\",\"areaGroup\":\"넓은\"}", "" })
    void 단지나_면적이_없거나_잘못되면_400이고_저장하지_않는다(String body) throws Exception {
        save(body).andExpect(status().isBadRequest())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON));

        verifyNoInteractions(service);
    }

    @Test
    void 없는_면적이면_ProblemDetail_404() throws Exception {
        willThrow(new NotFoundException("이 면적의 유효 거래가 없습니다")).given(service).save(MEMBER_ID, HELIO, 999);

        save("{\"aptSeq\":\"11710-8865\",\"areaGroup\":999}").andExpect(status().isNotFound())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value("이 면적의 유효 거래가 없습니다"));
    }

    @Test
    void 삭제하면_204이고_세션의_회원_id로_삭제한다() throws Exception {
        mockMvc.perform(delete(URL).with(loggedIn()).with(csrf())).andExpect(status().isNoContent());

        verify(service).delete(MEMBER_ID);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = { "GET", "PUT", "DELETE" })
    void 로그인하지_않으면_401이고_서비스를_부르지_않는다(String method) throws Exception {
        mockMvc.perform(MockMvcRequestBuilders.request(HttpMethod.valueOf(method), URL).with(csrf()))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(service);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = { "PUT", "DELETE" })
    void CSRF_토큰이_없으면_403이고_서비스를_부르지_않는다(String method) throws Exception {
        mockMvc.perform(MockMvcRequestBuilders.request(HttpMethod.valueOf(method), URL).with(loggedIn()))
                .andExpect(status().isForbidden());
        verifyNoInteractions(service);
    }

    private String getHome() throws Exception {
        return mockMvc.perform(get(URL).with(loggedIn())).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private ResultActions save(String body) throws Exception {
        return mockMvc.perform(put(URL).with(loggedIn()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private static RequestPostProcessor loggedIn() {
        LoginMember member = new LoginMember(MEMBER_ID, "me@example.com", MemberRole.USER, null);
        return authentication(UsernamePasswordAuthenticationToken.authenticated(member, null, member.getAuthorities()));
    }
}
