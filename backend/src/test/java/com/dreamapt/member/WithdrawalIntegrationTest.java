package com.dreamapt.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.willAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.dreamapt.support.TestcontainersConfiguration;
import com.dreamapt.support.TradeRows;

import jakarta.servlet.http.Cookie;

/**
 * 회원 탈퇴 (ADR 011 5절)를 실제 DB·필터 체인으로 돌린다. 쿠키는 LoginIntegrationTest처럼 브라우저가 하듯 주고받는다.
 * 429는 여기서 보지 않는다: 통합 테스트는 한도를 크게 올려 둔다 (WithdrawalRateLimitControllerTest).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class WithdrawalIntegrationTest {

    private static final String PASSWORD = "password123";
    private static final String APT = "11710-0001";
    private static final String ME = "withdraw-me@example.com";
    private static final String OTHER = "withdraw-other@example.com";

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    WithdrawalService withdrawalService;

    /** 평소에는 실제 SQL을 그대로 실행한다. 롤백 테스트만 deleteMember를 실패시킨다 */
    @MockitoSpyBean
    WithdrawalRepository withdrawalRepository;

    TradeRows rows;
    long eventId;

    /** 로그인한 브라우저 하나가 들고 있는 쿠키 */
    record Browser(Cookie session, Cookie xsrf) {
    }

    @BeforeEach
    void setUp() throws Exception {
        rows = new TradeRows(jdbc);
        cleanUp();
        rows.complex(APT, "헬리오시티", "11710");
        long tradeId = rows.trade(APT, LocalDate.of(2026, 3, 10)).insert();
        eventId = jdbc.queryForObject("""
                INSERT INTO new_high_event (trade_id, previous_max_amount, detected_at)
                VALUES (?, 90000, now()) RETURNING id
                """, Long.class, tradeId);
        signup(ME);
        signup(OTHER);
        addMemberData(ME);
        addMemberData(OTHER);
    }

    @AfterEach
    void cleanUp() {
        // member_home → apt_complex FK에는 CASCADE가 없다. 회원을 먼저 지워야 단지를 지울 수 있다
        jdbc.update("DELETE FROM member");
        rows.clear();
        jdbc.update("DELETE FROM spring_session");
    }

    @Test
    void 맞는_비밀번호면_204이고_회원_내_집_관심단지_알림_세션이_모두_지워진다() throws Exception {
        Browser browser = login(ME);
        long id = memberId(ME);

        MockHttpServletResponse response = withdraw(browser, PASSWORD)
                .andExpect(status().isNoContent())
                .andReturn().getResponse();

        assertThat(count("member WHERE id = ?", id)).isZero();
        assertThat(count("member_home WHERE member_id = ?", id)).isZero();
        assertThat(count("watchlist WHERE member_id = ?", id)).isZero();
        assertThat(count("notification WHERE member_id = ?", id)).isZero();
        assertThat(sessions(ME)).isZero();
        // 로그아웃처럼 이 브라우저의 세션·CSRF 쿠키도 지운다
        assertThat(response.getCookie("SESSION").getMaxAge()).isZero();
        assertThat(xsrfCookies(response)).anySatisfy(cookie -> assertThat(cookie.getMaxAge()).isZero());
        // 신고가 기록은 회원 데이터가 아니므로 남는다
        assertThat(count("new_high_event WHERE id = ?", eventId)).isEqualTo(1);
    }

    @Test
    void 다른_기기의_세션도_끝난다() throws Exception {
        Browser phone = login(ME);
        Browser laptop = login(ME);
        assertThat(sessions(ME)).isEqualTo(2);

        withdraw(laptop, PASSWORD).andExpect(status().isNoContent());

        me(phone).andExpect(status().isUnauthorized());
        me(laptop).andExpect(status().isUnauthorized());
        assertThat(count("spring_session_attributes")).isZero();
    }

    @Test
    void 비밀번호가_틀리면_400이고_아무것도_지우지_않는다() throws Exception {
        Browser browser = login(ME);

        withdraw(browser, "wrong-password")
                .andExpect(status().isBadRequest())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value("비밀번호가 맞지 않습니다"));

        assertNothingDeleted(ME);
        me(browser).andExpect(status().isOk());
    }

    @Test
    void BCrypt_한도_72바이트를_넘는_비밀번호도_틀린_비밀번호와_같은_400() throws Exception {
        withdraw(login(ME), "a".repeat(100))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("비밀번호가 맞지 않습니다"));

        assertNothingDeleted(ME);
    }

    @Test
    void 빈_비밀번호는_400이고_아무것도_지우지_않는다() throws Exception {
        withdraw(login(ME), " ").andExpect(status().isBadRequest());

        assertNothingDeleted(ME);
    }

    @Test
    void 다른_회원의_데이터와_세션은_그대로다() throws Exception {
        Browser mine = login(ME);
        Browser others = login(OTHER);

        withdraw(mine, PASSWORD).andExpect(status().isNoContent());

        assertNothingDeleted(OTHER);
        me(others).andExpect(status().isOk()).andExpect(jsonPath("$.email").value(OTHER));
    }

    @Test
    void 관리자도_탈퇴할_수_있다() throws Exception {
        jdbc.update("UPDATE member SET role = 'ADMIN' WHERE email = ?", ME);

        withdraw(login(ME), PASSWORD).andExpect(status().isNoContent());

        assertThat(count("member WHERE email = ?", ME)).isZero();
    }

    @Test
    void 로그인하지_않았으면_401() throws Exception {
        withdraw(new Browser(null, newXsrf()), PASSWORD).andExpect(status().isUnauthorized());
    }

    @Test
    void CSRF_헤더가_없으면_403이고_아무것도_지우지_않는다() throws Exception {
        Browser browser = login(ME);

        mockMvc.perform(post("/api/me/withdrawal")
                .cookie(browser.session(), browser.xsrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isForbidden());

        assertNothingDeleted(ME);
    }

    @Test
    void 탈퇴한_이메일로_다시_가입하면_빈_계정이다() throws Exception {
        long oldId = memberId(ME);
        withdraw(login(ME), PASSWORD).andExpect(status().isNoContent());

        signup(ME);

        long newId = memberId(ME);
        assertThat(newId).isNotEqualTo(oldId);
        assertThat(count("watchlist WHERE member_id = ?", newId)).isZero();
        me(login(ME)).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(newId));
    }

    @Test
    void 이미_없는_회원이면_아무_일도_하지_않는다() {
        withdrawalService.withdraw(-1L, PASSWORD);

        assertThat(count("member")).isEqualTo(2);
    }

    @Test
    void 회원_삭제가_실패하면_세션_삭제도_되돌린다() throws Exception {
        Browser browser = login(ME);
        long id = memberId(ME);
        AtomicInteger sessionsBeforeFailure = new AtomicInteger(-1);
        willAnswer(invocation -> {
            // 같은 트랜잭션 안에서 센다. 여기서 0이어야 아래 확인이 정말 롤백을 본 것이다
            sessionsBeforeFailure.set(sessions(ME));
            throw new DataIntegrityViolationException("회원 삭제 실패");
        }).given(withdrawalRepository).deleteMember(anyLong());

        assertThatThrownBy(() -> withdrawalService.withdraw(id, PASSWORD))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessage("회원 삭제 실패");

        assertThat(sessionsBeforeFailure).hasValue(0);
        assertNothingDeleted(ME);
        me(browser).andExpect(status().isOk());
    }

    /** 회원·내 집·관심단지·알림이 1행씩, 세션이 1개 남아 있다 (로그인을 한 번 한 뒤에 쓴다) */
    private void assertNothingDeleted(String email) {
        long id = memberId(email);
        assertThat(count("member_home WHERE member_id = ?", id)).isEqualTo(1);
        assertThat(count("watchlist WHERE member_id = ?", id)).isEqualTo(1);
        assertThat(count("notification WHERE member_id = ?", id)).isEqualTo(1);
        assertThat(sessions(email)).isEqualTo(1);
    }

    private void addMemberData(String email) {
        long id = memberId(email);
        jdbc.update("INSERT INTO member_home (member_id, apt_seq, area_group, updated_at) VALUES (?, ?, 85, now())",
                id, APT);
        jdbc.update("INSERT INTO watchlist (member_id, apt_seq, created_at) VALUES (?, ?, now())", id, APT);
        jdbc.update("INSERT INTO notification (member_id, new_high_event_id, created_at) VALUES (?, ?, now())",
                id, eventId);
    }

    private long memberId(String email) {
        return jdbc.queryForObject("SELECT id FROM member WHERE email = ?", Long.class, email);
    }

    private int sessions(String email) {
        return count("spring_session WHERE principal_name = ?", email);
    }

    private int count(String fromAndWhere, Object... args) {
        return jdbc.queryForObject("SELECT count(*) FROM " + fromAndWhere, Integer.class, args);
    }

    private void signup(String email) throws Exception {
        mockMvc.perform(withXsrf(post("/api/auth/signup"), newXsrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(email)))
                .andExpect(status().isCreated());
    }

    private Browser login(String email) throws Exception {
        MockHttpServletResponse response = mockMvc.perform(withXsrf(post("/api/auth/login"), newXsrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(email)))
                .andExpect(status().isOk())
                .andReturn().getResponse();
        List<Cookie> tokens = xsrfCookies(response);
        return new Browser(response.getCookie("SESSION"), tokens.get(tokens.size() - 1));
    }

    private ResultActions withdraw(Browser browser, String password) throws Exception {
        MockHttpServletRequestBuilder request = withXsrf(post("/api/me/withdrawal"), browser.xsrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"" + password + "\"}");
        if (browser.session() != null) {
            request.cookie(browser.session());
        }
        return mockMvc.perform(request);
    }

    private ResultActions me(Browser browser) throws Exception {
        return mockMvc.perform(get("/api/me").cookie(browser.session()));
    }

    private Cookie newXsrf() throws Exception {
        return mockMvc.perform(get("/api/ping")).andReturn().getResponse().getCookie("XSRF-TOKEN");
    }

    private static List<Cookie> xsrfCookies(MockHttpServletResponse response) {
        return Arrays.stream(response.getCookies()).filter(c -> c.getName().equals("XSRF-TOKEN")).toList();
    }

    private static MockHttpServletRequestBuilder withXsrf(MockHttpServletRequestBuilder request, Cookie token) {
        return request.cookie(token).header("X-XSRF-TOKEN", token.getValue());
    }

    private static String json(String email) {
        return "{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}";
    }
}
