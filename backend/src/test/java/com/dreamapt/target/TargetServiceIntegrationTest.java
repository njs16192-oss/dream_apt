package com.dreamapt.target;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import com.dreamapt.complex.ComplexQueryRepository;
import com.dreamapt.home.MemberHomeRepository;
import com.dreamapt.simulator.HomeRef;
import com.dreamapt.simulator.MoveBudget;
import com.dreamapt.simulator.MoveEstimate;
import com.dreamapt.simulator.PriceEstimate;
import com.dreamapt.simulator.SimulatorQueryRepository;
import com.dreamapt.simulator.SimulatorService;
import com.dreamapt.support.TestMembers;
import com.dreamapt.support.TestcontainersConfiguration;
import com.dreamapt.support.TradeRows;
import com.dreamapt.watchlist.WatchlistRepository;

/** 내 집과 관심단지 비교 (ADR 013 ⑧). 차이 계산의 경우의 수는 TargetGapTest가 본다 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class TargetServiceIntegrationTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    /** 기준일 2026-10-25 */
    private static final Clock CLOCK = Clock
            .fixed(LocalDate.of(2026, 10, 25).atTime(9, 0).atZone(SEOUL).toInstant(), SEOUL);

    private static final String HELIO = "11710-8865";
    private static final String PARK = "11710-6266";
    private static final String RAEMIAN = "11680-1";

    @Autowired
    MemberHomeRepository homeRepository;

    @Autowired
    WatchlistRepository watchlistRepository;

    @Autowired
    SimulatorQueryRepository priceRepository;

    @Autowired
    ComplexQueryRepository complexRepository;

    @Autowired
    JdbcTemplate jdbc;

    TradeRows rows;
    TargetService service;
    long me;
    long other;

    @BeforeEach
    void setUp() {
        rows = new TradeRows(jdbc);
        cleanUp();
        rows.complex(HELIO, "헬리오시티", "11710");
        rows.complex(PARK, "파크리오", "11710");
        rows.complex(RAEMIAN, "래미안", "11680");
        me = TestMembers.insert(jdbc, "me@example.com");
        other = TestMembers.insert(jdbc, "other@example.com");
        service = new TargetService(homeRepository, watchlistRepository, priceRepository, CLOCK);
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM member");
        rows.clear();
    }

    @Test
    void 내_집과_목표의_예상가와_지금_차이와_1년_전_차이를_준다() {
        sales(HELIO, LocalDate.of(2026, 6, 1), 3, 200_000);
        sales(HELIO, LocalDate.of(2025, 6, 1), 3, 180_000);
        sales(PARK, LocalDate.of(2026, 6, 1), 4, 250_000);
        sales(PARK, LocalDate.of(2025, 6, 1), 3, 210_000);
        homeRepository.save(me, HELIO, 85);
        watch(me, PARK, 85, 1);

        TargetComparison result = service.compare(me);

        assertThat(result.baseDate()).isEqualTo(LocalDate.of(2026, 10, 25));
        assertThat(result.provisionalFrom()).isEqualTo(YearMonth.of(2026, 9));
        assertThat(result.home()).isEqualTo(new TargetHome(HELIO, "헬리오시티", "송파구", 85,
                new PriceEstimate(200_000, 6, 3, false, false)));
        assertThat(result.targets()).containsExactly(new TargetItem(PARK, "파크리오", "송파구", 85,
                new PriceEstimate(250_000, 6, 4, false, false), 50_000, 30_000, 20_000));
    }

    /** 내 집은 6개월, 목표는 12개월로 넓힌 예상가 */
    @Test
    void 예상가와_차이가_시뮬레이터와_같다() {
        sales(HELIO, LocalDate.of(2026, 6, 1), 3, 200_000);
        sales(PARK, LocalDate.of(2026, 9, 1), 2, 250_000);
        sales(PARK, LocalDate.of(2026, 1, 1), 3, 230_000);
        homeRepository.save(me, HELIO, 85);
        watch(me, PARK, 85, 1);

        TargetComparison result = service.compare(me);

        MoveEstimate simulator = new SimulatorService(priceRepository, complexRepository, CLOCK)
                .getEstimate(new HomeRef(HELIO, 85), new HomeRef(PARK, 85), new MoveBudget(null, null, 0, 0, 0));
        TargetItem target = result.targets().get(0);
        assertThat(result.home().estimate()).isEqualTo(simulator.from().estimate());
        assertThat(target.estimate()).isEqualTo(simulator.to().estimate());
        assertThat(target.gap()).isEqualTo(simulator.to().price() - simulator.from().price()).isEqualTo(30_000);
        assertThat(target.gapChange()).isNull();
    }

    @Test
    void 내_집을_저장하지_않았으면_목표의_예상가만_준다() {
        sales(PARK, LocalDate.of(2026, 6, 1), 3, 250_000);
        watch(me, PARK, 85, 1);

        TargetComparison result = service.compare(me);

        assertThat(result.home()).isNull();
        assertThat(result.targets()).containsExactly(new TargetItem(PARK, "파크리오", "송파구", 85,
                new PriceEstimate(250_000, 6, 3, false, false), null, null, null));
    }

    @Test
    void 목표_면적을_고르지_않은_단지는_짐작하지_않고_비운다() {
        sales(HELIO, LocalDate.of(2026, 6, 1), 3, 200_000);
        sales(PARK, LocalDate.of(2026, 6, 1), 3, 250_000);
        homeRepository.save(me, HELIO, 85);
        watch(me, PARK, null, 1);

        assertThat(service.compare(me).targets())
                .containsExactly(new TargetItem(PARK, "파크리오", "송파구", null, null, null, null, null));
    }

    @Test
    void 최근_거래가_없는_내_집이나_목표는_예상가와_차이가_없다() {
        sales(HELIO, LocalDate.of(2024, 6, 1), 3, 200_000);
        sales(PARK, LocalDate.of(2026, 6, 1), 3, 250_000);
        homeRepository.save(me, HELIO, 85);
        watch(me, PARK, 85, 1);
        watch(me, RAEMIAN, 85, 2);

        TargetComparison result = service.compare(me);

        assertThat(result.home().estimate()).isNull();
        assertThat(result.targets()).extracting(TargetItem::aptSeq, target -> target.estimate() != null, TargetItem::gap)
                .containsExactly(tuple(RAEMIAN, false, null), tuple(PARK, true, null));
    }

    @Test
    void 목표가_내_집과_같으면_차이는_0이다() {
        sales(HELIO, LocalDate.of(2026, 6, 1), 3, 200_000);
        homeRepository.save(me, HELIO, 85);
        watch(me, HELIO, 85, 1);

        assertThat(service.compare(me).targets()).singleElement().extracting(TargetItem::gap).isEqualTo(0);
    }

    @Test
    void 최근에_추가한_순서다() {
        watch(me, HELIO, 85, 2);
        watch(me, PARK, null, 3);
        watch(me, RAEMIAN, 85, 1);

        assertThat(service.compare(me).targets()).extracting(TargetItem::aptSeq).containsExactly(PARK, HELIO, RAEMIAN);
    }

    @Test
    void 다른_회원의_내_집과_목표는_섞이지_않는다() {
        sales(HELIO, LocalDate.of(2026, 6, 1), 3, 200_000);
        sales(PARK, LocalDate.of(2026, 6, 1), 3, 250_000);
        homeRepository.save(other, HELIO, 85);
        watch(other, RAEMIAN, 85, 1);
        watch(me, PARK, 85, 1);

        TargetComparison result = service.compare(me);

        assertThat(result.home()).isNull();
        assertThat(result.targets()).extracting(TargetItem::aptSeq, TargetItem::gap).containsExactly(tuple(PARK, null));
    }

    @Test
    void 저장한_것이_없으면_비어_있다() {
        TargetComparison result = service.compare(me);

        assertThat(result.home()).isNull();
        assertThat(result.targets()).isEmpty();
    }

    /** day가 클수록 최근에 추가한 것 */
    private void watch(long memberId, String aptSeq, Integer areaGroup, int day) {
        watchlistRepository.add(memberId, aptSeq, areaGroup);
        jdbc.update("UPDATE watchlist SET created_at = make_timestamptz(2026, 10, ?, 9, 0, 0) "
                + "WHERE member_id = ? AND apt_seq = ?", day, memberId, aptSeq);
    }

    private void sales(String aptSeq, LocalDate dealDate, int count, int amount) {
        rows.trades(aptSeq, dealDate, count, amount);
    }
}
