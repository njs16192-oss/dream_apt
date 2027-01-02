package com.dreamapt.simulator;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import com.dreamapt.simulator.SimulatorQueryRepository.RecentPrices;
import com.dreamapt.support.TestcontainersConfiguration;
import com.dreamapt.support.TradeRows;

/** 여러 집의 최근 가격 SQL. 시뮬레이터와 목표 비교가 함께 쓴다 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class RecentPricesIntegrationTest {

    /** 6개월 = 2026-04-26부터, 12개월 = 2025-10-26부터, 1년 전 = 2025-04-26 ~ 2025-10-25 */
    private static final LocalDate BASE = LocalDate.of(2026, 10, 25);

    private static final HomeRef HELIO = new HomeRef("11710-8865", 85);
    private static final HomeRef HELIO_SMALL = new HomeRef("11710-8865", 60);
    private static final HomeRef PARK = new HomeRef("11710-6266", 85);
    private static final RecentPrices NO_TRADES = new RecentPrices(null, 0, null, 0, 0, null, 0);

    @Autowired
    SimulatorQueryRepository repository;

    @Autowired
    JdbcTemplate jdbc;

    TradeRows rows;

    @BeforeEach
    void setUp() {
        rows = new TradeRows(jdbc);
        rows.clear();
        rows.complex(HELIO.aptSeq(), "헬리오시티", "11710");
        rows.complex(PARK.aptSeq(), "파크리오", "11710");
    }

    @Test
    void 일년_전_거래가_있어도_최근_6개월과_12개월_값은_그대로다() {
        sale(HELIO, LocalDate.of(2026, 6, 1), 120_000);
        sale(HELIO, LocalDate.of(2026, 1, 1), 100_000);
        RecentPrices before = find(HELIO);
        assertThat(before).isEqualTo(new RecentPrices(120_000, 1, 110_000, 2, 0, null, 0));

        sale(HELIO, LocalDate.of(2025, 10, 25), 10_000);
        sale(HELIO, LocalDate.of(2025, 8, 1), 20_000);
        sale(HELIO, LocalDate.of(2025, 4, 26), 30_000);

        assertThat(find(HELIO)).isEqualTo(new RecentPrices(120_000, 1, 110_000, 2, 0, 20_000, 3));
    }

    @Test
    void 일년_전_기간은_18개월_전_다음_날부터_12개월_전_그날까지다() {
        sale(HELIO, LocalDate.of(2025, 4, 25), 900_000);
        assertThat(find(HELIO)).as("18개월 전 그날").isEqualTo(NO_TRADES);

        sale(HELIO, LocalDate.of(2025, 4, 26), 100_000);
        assertThat(find(HELIO)).as("18개월 전 다음 날").isEqualTo(new RecentPrices(null, 0, null, 0, 0, 100_000, 1));

        sale(HELIO, LocalDate.of(2025, 10, 25), 110_000);
        assertThat(find(HELIO)).as("12개월 전 그날").isEqualTo(new RecentPrices(null, 0, null, 0, 0, 105_000, 2));

        sale(HELIO, LocalDate.of(2025, 10, 26), 200_000);
        assertThat(find(HELIO)).as("12개월 전 다음 날은 최근 12개월")
                .isEqualTo(new RecentPrices(null, 0, 200_000, 1, 0, 105_000, 2));
    }

    @Test
    void 여러_집의_가격이_섞이지_않고_거래가_없는_집도_들어_있다() {
        HomeRef noTrades = new HomeRef(PARK.aptSeq(), 60);
        sale(HELIO, LocalDate.of(2026, 9, 1), 100_000);
        sale(HELIO, LocalDate.of(2025, 9, 1), 90_000);
        rows.trade(HELIO.aptSeq(), LocalDate.of(2026, 6, 1)).area("59.96").amount(70_000).insert();
        sale(PARK, LocalDate.of(2026, 1, 1), 150_000);

        assertThat(find(List.of(HELIO, PARK, HELIO_SMALL, noTrades))).containsExactlyInAnyOrderEntriesOf(Map.of(
                HELIO, new RecentPrices(100_000, 1, 100_000, 1, 1, 90_000, 1),
                HELIO_SMALL, new RecentPrices(70_000, 1, 70_000, 1, 0, null, 0),
                PARK, new RecentPrices(null, 0, 150_000, 1, 0, null, 0),
                noTrades, NO_TRADES));
    }

    @Test
    void 같은_집이_두_번_와도_거래를_두_번_세지_않는다() {
        sale(HELIO, LocalDate.of(2026, 6, 1), 100_000);

        assertThat(find(List.of(HELIO, HELIO)))
                .isEqualTo(Map.of(HELIO, new RecentPrices(100_000, 1, 100_000, 1, 0, null, 0)));
    }

    @Test
    void 집이_없으면_비어_있다() {
        assertThat(find(List.of())).isEmpty();
    }

    @Test
    void 일년_전에서도_일괄_해제_사라진_거래를_빼고_HALF_UP으로_반올림한다() {
        sale(HELIO, LocalDate.of(2025, 9, 1), 100_000);
        sale(HELIO, LocalDate.of(2025, 9, 2), 100_005);
        rows.trades(HELIO.aptSeq(), LocalDate.of(2025, 9, 3), 10, 50_000);
        rows.trade(HELIO.aptSeq(), LocalDate.of(2025, 9, 4)).amount(900_000).cancelled().insert();
        rows.trade(HELIO.aptSeq(), LocalDate.of(2025, 9, 5)).amount(900_000).missing().insert();

        assertThat(find(HELIO)).isEqualTo(new RecentPrices(null, 0, null, 0, 0, 100_003, 2));
    }

    private RecentPrices find(HomeRef home) {
        return find(List.of(home)).get(home);
    }

    private Map<HomeRef, RecentPrices> find(List<HomeRef> homes) {
        return repository.findRecentPrices(homes, BASE, LocalDate.of(2026, 9, 1));
    }

    private void sale(HomeRef home, LocalDate dealDate, int amount) {
        rows.trade(home.aptSeq(), dealDate).amount(amount).insert();
    }
}
