package com.dreamapt.home;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.time.OffsetDateTime;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import com.dreamapt.common.NotFoundException;
import com.dreamapt.support.TestMembers;
import com.dreamapt.support.TestcontainersConfiguration;
import com.dreamapt.support.TradeRows;

/** 내 집 저장·조회·삭제 규칙 (ADR 013 ⑤: 회원당 1개) */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class MemberHomeServiceIntegrationTest {

    private static final String HELIO = "11710-8865";
    private static final String RAEMIAN = "11680-1";

    @Autowired
    MemberHomeService service;

    @Autowired
    JdbcTemplate jdbc;

    TradeRows rows;
    long me;
    long other;

    @BeforeEach
    void setUp() {
        rows = new TradeRows(jdbc);
        cleanUp();
        rows.complex(HELIO, "헬리오시티", "11710");
        rows.complex(RAEMIAN, "래미안", "11680");
        rows.trade(HELIO, LocalDate.of(2026, 10, 1)).insert(); // 84.99㎡ → 85
        rows.trade(HELIO, LocalDate.of(2026, 10, 1)).area("59.96").insert();
        rows.trade(RAEMIAN, LocalDate.of(2026, 10, 1)).insert();
        rows.trade(RAEMIAN, LocalDate.of(2026, 10, 1)).area("59.96").cancelled().insert();
        me = TestMembers.insert(jdbc, "me@example.com");
        other = TestMembers.insert(jdbc, "other@example.com");
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM member");
        rows.clear();
    }

    @Test
    void 저장하지_않았으면_비어_있다() {
        assertThat(service.find(me)).isEmpty();
    }

    @Test
    void 저장한_집을_단지명과_구_이름과_함께_준다() {
        service.save(me, HELIO, 85);

        assertThat(service.find(me)).contains(new MemberHome(HELIO, "헬리오시티", "11710", "송파구", 85));
    }

    @Test
    void 다시_저장하면_단지와_면적을_바꾸고_행은_하나다() {
        service.save(me, HELIO, 60);

        service.save(me, RAEMIAN, 85);

        assertThat(service.find(me)).contains(new MemberHome(RAEMIAN, "래미안", "11680", "강남구", 85));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_home", Integer.class)).isEqualTo(1);
    }

    @Test
    void 같은_단지의_면적만_바꿀_수_있고_저장_시각도_바뀐다() {
        service.save(me, HELIO, 60);
        jdbc.update("UPDATE member_home SET updated_at = '2026-01-01T00:00:00Z'");

        service.save(me, HELIO, 85);

        assertThat(service.find(me)).get().extracting(MemberHome::areaGroup).isEqualTo(85);
        assertThat(jdbc.queryForObject("SELECT updated_at FROM member_home", OffsetDateTime.class))
                .isAfter(OffsetDateTime.parse("2026-01-01T00:00:00Z"));
    }

    @Test
    void 없는_단지는_404이고_저장된_집은_그대로다() {
        service.save(me, HELIO, 85);

        assertThatThrownBy(() -> service.save(me, "99999-1", 85))
                .isInstanceOf(NotFoundException.class)
                .hasMessage("단지를 찾을 수 없습니다");
        assertThat(service.find(me)).get().extracting(MemberHome::aptSeq).isEqualTo(HELIO);
    }

    @Test
    void 유효_거래가_없는_면적은_404이고_저장된_집은_그대로다() {
        service.save(me, HELIO, 85);

        // 래미안 60㎡는 해제 거래뿐이다
        assertThatThrownBy(() -> service.save(me, RAEMIAN, 60))
                .isInstanceOf(NotFoundException.class)
                .hasMessage("이 면적의 유효 거래가 없습니다");
        assertThat(service.find(me)).get().extracting(MemberHome::aptSeq).isEqualTo(HELIO);
    }

    @Test
    void 저장과_삭제는_다른_회원의_집에_영향을_주지_않는다() {
        service.save(me, HELIO, 85);
        service.save(other, HELIO, 60);

        service.save(me, RAEMIAN, 85);
        service.delete(me);

        assertThat(service.find(me)).isEmpty();
        assertThat(service.find(other)).get().extracting(MemberHome::areaGroup).isEqualTo(60);
    }

    @Test
    void 저장한_집이_없어도_삭제는_오류가_없다() {
        service.delete(me);

        assertThat(service.find(me)).isEmpty();
    }
}
