package com.dreamapt.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import com.dreamapt.common.BadRequestException;
import com.dreamapt.common.NotFoundException;
import com.dreamapt.complex.ComplexQueryRepository;
import com.dreamapt.support.TestcontainersConfiguration;
import com.dreamapt.support.TradeRows;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class SimulatorServiceIntegrationTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    /** 집계 중 = 2026-09, 2026-10 */
    private static final LocalDate BASE_DATE = LocalDate.of(2026, 10, 25);

    private static final HomeRef HELIO = new HomeRef("11710-8865", 85);
    private static final HomeRef HELIO_SMALL = new HomeRef("11710-8865", 60);
    private static final HomeRef PARK = new HomeRef("11710-6266", 85);

    @Autowired
    SimulatorQueryRepository repository;

    @Autowired
    ComplexQueryRepository complexRepository;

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

    @Nested
    class 가격_차이 {

        @Test
        void 분기마다_두_집의_중앙값과_건수와_차이를_준다() {
            sale(HELIO, LocalDate.of(2026, 4, 1), 100_000);
            sale(HELIO, LocalDate.of(2026, 5, 10), 110_000);
            sale(HELIO, LocalDate.of(2026, 6, 30), 150_000);
            sale(PARK, LocalDate.of(2026, 5, 20), 170_000);

            PriceGap gap = gap(HELIO, PARK);

            assertThat(gap.baseDate()).isEqualTo(BASE_DATE);
            assertThat(gap.provisionalFrom()).isEqualTo(YearMonth.of(2026, 9));
            assertThat(gap.from()).isEqualTo(new GapHome("11710-8865", "헬리오시티", 85));
            assertThat(gap.to()).isEqualTo(new GapHome("11710-6266", "파크리오", 85));
            assertThat(gap.quarters()).containsExactly(
                    new GapQuarter(YearMonth.of(2026, 4), 110_000, 3, 170_000, 1, 60_000, false));
        }

        @Test
        void 목표_집이_더_싸면_차이는_음수다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 170_000);
            sale(PARK, LocalDate.of(2026, 5, 1), 100_000);

            assertThat(gap(HELIO, PARK).quarters()).extracting(GapQuarter::gap).containsExactly(-70_000);
        }

        @Test
        void 분기는_첫_달_1일에_바뀌고_오름차순이다() {
            sale(PARK, LocalDate.of(2026, 7, 1), 130_000);
            sale(HELIO, LocalDate.of(2026, 7, 1), 120_000);
            sale(HELIO, LocalDate.of(2026, 6, 30), 110_000);
            sale(PARK, LocalDate.of(2026, 6, 30), 115_000);
            sale(HELIO, LocalDate.of(2025, 12, 31), 100_000);
            sale(PARK, LocalDate.of(2025, 12, 31), 101_000);

            assertThat(gap(HELIO, PARK).quarters()).extracting(GapQuarter::startMonth, GapQuarter::gap)
                    .containsExactly(
                            tuple(YearMonth.of(2025, 10), 1_000),
                            tuple(YearMonth.of(2026, 4), 5_000),
                            tuple(YearMonth.of(2026, 7), 10_000));
        }

        @Test
        void 한쪽만_거래가_있으면_다른_쪽과_차이는_비고_건수는_0이다() {
            sale(HELIO, LocalDate.of(2026, 1, 10), 100_000);
            sale(PARK, LocalDate.of(2026, 4, 10), 130_000);

            assertThat(gap(HELIO, PARK).quarters()).containsExactly(
                    new GapQuarter(YearMonth.of(2026, 1), 100_000, 1, null, 0, null, false),
                    new GapQuarter(YearMonth.of(2026, 4), null, 0, 130_000, 1, null, false));
        }

        @Test
        void 두_집_모두_거래가_없는_분기는_빠진다() {
            sale(HELIO, LocalDate.of(2025, 1, 10), 100_000);
            sale(PARK, LocalDate.of(2026, 4, 10), 130_000);

            assertThat(gap(HELIO, PARK).quarters()).extracting(GapQuarter::startMonth)
                    .containsExactly(YearMonth.of(2025, 1), YearMonth.of(2026, 4));
        }

        @Test
        void 다른_면적만_거래된_분기도_빠진다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            sale(PARK, LocalDate.of(2026, 5, 1), 130_000);
            sale(HELIO_SMALL, LocalDate.of(2025, 1, 10), 80_000);
            rows.trade(PARK.aptSeq(), LocalDate.of(2025, 4, 10)).amount(90_000).area("59.96").insert();

            assertThat(gap(HELIO, PARK).quarters()).extracting(GapQuarter::startMonth)
                    .containsExactly(YearMonth.of(2026, 4));
        }

        @Test
        void 짝수_건이면_가운데_두_값의_평균을_HALF_UP으로_반올림한다() {
            // 평균 100,002.5와 200,004.5. ROUND(double)이면 짝수 쪽인 100,002와 200,004가 된다
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            sale(HELIO, LocalDate.of(2026, 5, 2), 100_005);
            sale(PARK, LocalDate.of(2026, 5, 1), 200_004);
            sale(PARK, LocalDate.of(2026, 5, 2), 200_005);

            assertThat(gap(HELIO, PARK).quarters())
                    .extracting(GapQuarter::fromMedian, GapQuarter::toMedian)
                    .containsExactly(tuple(100_003, 200_005));
        }

        @Test
        void 일괄_해제_사라진_거래와_다른_면적은_섞이지_않는다() {
            for (HomeRef home : new HomeRef[] { HELIO, PARK }) {
                sale(home, LocalDate.of(2026, 5, 1), 100_000);
                rows.trades(home.aptSeq(), LocalDate.of(2026, 5, 2), 10, 50_000);
                rows.trade(home.aptSeq(), LocalDate.of(2026, 5, 3)).amount(900_000).cancelled().insert();
                rows.trade(home.aptSeq(), LocalDate.of(2026, 5, 4)).amount(900_000).missing().insert();
                rows.trade(home.aptSeq(), LocalDate.of(2026, 5, 5)).amount(70_000).area("59.96").insert();
            }

            assertThat(gap(HELIO, PARK).quarters()).containsExactly(
                    new GapQuarter(YearMonth.of(2026, 4), 100_000, 1, 100_000, 1, 0, false));
        }

        @Test
        void 두_집의_면적이_달라도_각자의_면적만_본다() {
            sale(HELIO_SMALL, LocalDate.of(2026, 5, 1), 80_000);
            sale(HELIO, LocalDate.of(2026, 5, 2), 100_000);
            sale(PARK, LocalDate.of(2026, 5, 3), 130_000);
            rows.trade(PARK.aptSeq(), LocalDate.of(2026, 5, 4)).amount(90_000).area("59.96").insert();

            assertThat(gap(HELIO_SMALL, PARK).quarters()).containsExactly(
                    new GapQuarter(YearMonth.of(2026, 4), 80_000, 1, 130_000, 1, 50_000, false));
        }

        @Test
        void 같은_단지의_다른_면적끼리_비교할_수_있다() {
            sale(HELIO_SMALL, LocalDate.of(2026, 5, 1), 80_000);
            sale(HELIO, LocalDate.of(2026, 5, 2), 100_000);

            assertThat(gap(HELIO_SMALL, HELIO).quarters()).containsExactly(
                    new GapQuarter(YearMonth.of(2026, 4), 80_000, 1, 100_000, 1, 20_000, false));
        }

        @Test
        void 기준일이_속한_달까지만_본다() {
            sale(HELIO, LocalDate.of(2026, 10, 31), 100_000);
            sale(HELIO, LocalDate.of(2026, 11, 1), 900_000);
            sale(PARK, LocalDate.of(2026, 10, 1), 130_000);

            assertThat(gap(HELIO, PARK).quarters()).containsExactly(
                    new GapQuarter(YearMonth.of(2026, 10), 100_000, 1, 130_000, 1, 30_000, true));
        }
    }

    @Nested
    class 집계_중 {

        @BeforeEach
        void 분기마다_한_건씩() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            sale(HELIO, LocalDate.of(2026, 8, 1), 100_000);
            sale(HELIO, LocalDate.of(2026, 10, 1), 100_000);
            sale(PARK, LocalDate.of(2026, 5, 1), 130_000);
        }

        @Test
        void 분기의_마지막_달이_provisionalFrom과_같으면_집계_중이다() {
            // provisionalFrom = 2026-09. 3분기의 마지막 달은 9월, 4분기의 마지막 달은 아직 오지 않은 12월
            assertThat(gap(HELIO, PARK, LocalDate.of(2026, 10, 25)).quarters())
                    .extracting(GapQuarter::startMonth, GapQuarter::provisional)
                    .containsExactly(
                            tuple(YearMonth.of(2026, 4), false),
                            tuple(YearMonth.of(2026, 7), true),
                            tuple(YearMonth.of(2026, 10), true));
        }

        @Test
        void 분기의_마지막_달이_provisionalFrom보다_이르면_확정이다() {
            // provisionalFrom = 2026-10
            assertThat(gap(HELIO, PARK, LocalDate.of(2026, 11, 10)).quarters())
                    .extracting(GapQuarter::startMonth, GapQuarter::provisional)
                    .containsExactly(
                            tuple(YearMonth.of(2026, 4), false),
                            tuple(YearMonth.of(2026, 7), false),
                            tuple(YearMonth.of(2026, 10), true));
        }
    }

    @Nested
    class 없는_집 {

        @Test
        void 두_집이_완전히_같으면_잘못된_요청이다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);

            assertThatThrownBy(() -> gap(HELIO, HELIO)).isInstanceOf(BadRequestException.class);
        }

        @Test
        void 단지가_없으면_찾을_수_없다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            HomeRef none = new HomeRef("99999-1", 85);

            assertThatThrownBy(() -> gap(HELIO, none)).isInstanceOf(NotFoundException.class)
                    .hasMessageContaining("단지가 없습니다");
            assertThatThrownBy(() -> gap(none, HELIO)).isInstanceOf(NotFoundException.class)
                    .hasMessageContaining("단지가 없습니다");
        }

        @Test
        void 그_면적의_유효_거래가_한_번도_없으면_찾을_수_없다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            // 해제된 거래만 있는 면적은 유효 거래가 없는 것이다
            rows.trade(PARK.aptSeq(), LocalDate.of(2026, 5, 1)).cancelled().insert();

            assertThatThrownBy(() -> gap(HELIO, PARK)).isInstanceOf(NotFoundException.class)
                    .hasMessageContaining("유효 거래가 없습니다");
            assertThatThrownBy(() -> gap(PARK, HELIO)).isInstanceOf(NotFoundException.class)
                    .hasMessageContaining("유효 거래가 없습니다");
        }

        @Test
        void 두_집의_거래가_모두_일괄_거래면_오류가_아니라_빈_추이다() {
            rows.trades(HELIO.aptSeq(), LocalDate.of(2026, 5, 1), 10, 100_000);
            rows.trades(PARK.aptSeq(), LocalDate.of(2026, 5, 1), 10, 130_000);

            assertThat(gap(HELIO, PARK).quarters()).isEmpty();
        }
    }

    private void sale(HomeRef home, LocalDate dealDate, int amount) {
        rows.trade(home.aptSeq(), dealDate).amount(amount).area(home.areaGroup() == 60 ? "59.96" : "84.99").insert();
    }

    private PriceGap gap(HomeRef from, HomeRef to) {
        return gap(from, to, BASE_DATE);
    }

    private PriceGap gap(HomeRef from, HomeRef to, LocalDate baseDate) {
        Clock clock = Clock.fixed(baseDate.atTime(9, 0).atZone(SEOUL).toInstant(), SEOUL);
        return new SimulatorService(repository, complexRepository, clock).getGap(from, to);
    }
}
