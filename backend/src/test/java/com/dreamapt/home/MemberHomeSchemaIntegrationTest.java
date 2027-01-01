package com.dreamapt.home;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import com.dreamapt.support.TestMembers;
import com.dreamapt.support.TestcontainersConfiguration;
import com.dreamapt.support.TradeRows;

/** V18의 제약. 코드를 거치지 않고 DB가 직접 막는지 본다 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class MemberHomeSchemaIntegrationTest {

    private static final String HELIO = "11710-8865";
    private static final String INSERT =
            "INSERT INTO member_home (member_id, apt_seq, area_group, updated_at) VALUES (?, ?, ?, now())";

    @Autowired
    JdbcTemplate jdbc;

    TradeRows rows;
    long me;

    @BeforeEach
    void setUp() {
        rows = new TradeRows(jdbc);
        cleanUp();
        rows.complex(HELIO, "헬리오시티", "11710");
        me = TestMembers.insert(jdbc, "me@example.com");
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM member");
        rows.clear();
    }

    /**
     * 현금·대출·직접 입력한 가격은 저장하지 않는다 (ADR 013 ⑤).
     * 컬럼을 늘리면 이 테스트가 깨진다. 금액이 아닌지 확인하고, 개인정보 처리방침도 함께 고친 뒤에 목록을 바꾼다.
     */
    @Test
    void 집을_저장하는_테이블에는_정해진_컬럼만_있고_금액_컬럼이_없다() {
        assertThat(columns("member_home"))
                .containsExactlyInAnyOrder("member_id", "apt_seq", "area_group", "updated_at");
        assertThat(columns("watchlist"))
                .containsExactlyInAnyOrder("member_id", "apt_seq", "area_group", "created_at");
    }

    @Test
    void 없는_단지는_외래_키가_막는다() {
        assertThatThrownBy(() -> jdbc.update(INSERT, me, "99999-1", 85))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("foreign key");
    }

    @Test
    void 내_집으로_저장된_단지는_지울_수_없다() {
        jdbc.update(INSERT, me, HELIO, 85);

        assertThatThrownBy(() -> jdbc.update("DELETE FROM apt_complex WHERE apt_seq = ?", HELIO))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void 회원당_한_행만_들어간다() {
        jdbc.update(INSERT, me, HELIO, 85);

        assertThatThrownBy(() -> jdbc.update(INSERT, me, HELIO, 60)).isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    void 내_집의_면적은_비울_수_없다() {
        assertThatThrownBy(() -> jdbc.update(INSERT, me, HELIO, null))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("area_group");
    }

    @Test
    void 회원을_지우면_내_집도_지워진다() {
        jdbc.update(INSERT, me, HELIO, 85);

        jdbc.update("DELETE FROM member WHERE id = ?", me);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_home", Integer.class)).isZero();
    }

    private List<String> columns(String table) {
        return jdbc.queryForList("""
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = ?
                """, String.class, table);
    }
}
