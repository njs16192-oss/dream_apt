package com.dreamapt.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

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

/** 예상가와 필요한 돈 (ADR 013 ②③). 세율·요율의 경계는 MoveCostCalculatorTest가 본다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class SimulatorEstimateIntegrationTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    /** 기준일 2026-10-25. 6개월 = 04-26부터, 12개월 = 2025-10-26부터, 집계 중 = 2026-09부터 */
    private static final Clock CLOCK = Clock
            .fixed(LocalDate.of(2026, 10, 25).atTime(9, 0).atZone(SEOUL).toInstant(), SEOUL);

    private static final HomeRef HELIO = new HomeRef("11710-8865", 85);
    private static final HomeRef PARK = new HomeRef("11710-6266", 85);
    private static final MoveBudget NO_INPUT = new MoveBudget(null, null, 0, 0, 0);

    @Autowired
    SimulatorQueryRepository repository;

    @Autowired
    ComplexQueryRepository complexRepository;

    @Autowired
    JdbcTemplate jdbc;

    TradeRows rows;
    SimulatorService service;

    @BeforeEach
    void setUp() {
        rows = new TradeRows(jdbc);
        rows.clear();
        rows.complex(HELIO.aptSeq(), "헬리오시티", "11710");
        rows.complex(PARK.aptSeq(), "파크리오", "11710");
        // 비교 상대. 2024년 거래라 예상가는 없고 404도 아니다
        sale(PARK, LocalDate.of(2024, 1, 10), 1);
        service = new SimulatorService(repository, complexRepository, CLOCK);
    }

    @Nested
    class 예상가 {

        @Test
        void 최근_6개월에_3건이면_그_중앙값이다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            sale(HELIO, LocalDate.of(2026, 6, 1), 120_000);
            sale(HELIO, LocalDate.of(2026, 7, 1), 110_000);
            sale(HELIO, LocalDate.of(2026, 1, 1), 10_000);

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(110_000, 6, 3, false, false));
        }

        @Test
        void 최근_6개월에_2건이면_12개월로_넓히고_거래_적음이다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 120_000);
            sale(HELIO, LocalDate.of(2026, 6, 1), 130_000);
            sale(HELIO, LocalDate.of(2026, 1, 1), 100_000);

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(120_000, 12, 3, true, false));
        }

        @Test
        void 최근_12개월에_한_건뿐이어도_값을_준다() {
            sale(HELIO, LocalDate.of(2026, 1, 1), 100_000);

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(100_000, 12, 1, true, false));
        }

        @Test
        void 최근_12개월에_거래가_없으면_값이_없다() {
            sale(HELIO, LocalDate.of(2025, 10, 25), 100_000);

            MoveEstimate result = service.getEstimate(HELIO, PARK, NO_INPUT);

            assertThat(result.from()).isEqualTo(new EstimateHome("11710-8865", "헬리오시티", 85, null, null));
        }

        @Test
        void 기간은_6개월_전과_12개월_전_다음_날부터다() {
            sale(HELIO, LocalDate.of(2026, 4, 25), 900_000);
            sale(HELIO, LocalDate.of(2026, 4, 26), 100_000);
            sale(HELIO, LocalDate.of(2026, 4, 26), 101_000);
            sale(HELIO, LocalDate.of(2026, 4, 26), 102_000);

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(101_000, 6, 3, false, false));

            rows.clear();
            setUp();
            sale(HELIO, LocalDate.of(2025, 10, 25), 900_000);
            sale(HELIO, LocalDate.of(2025, 10, 26), 100_000);

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(100_000, 12, 1, true, false));
        }

        /** SQL은 1년 전 6개월(2025-04-26 ~ 10-25)도 함께 읽는다. 그 거래가 예상가에 섞이면 안 된다 */
        @Test
        void 십이개월로_넓혀도_1년_전_거래는_섞이지_않는다() {
            sale(HELIO, LocalDate.of(2026, 1, 1), 100_000);
            sale(HELIO, LocalDate.of(2026, 1, 2), 110_000);
            for (int day = 1; day <= 5; day++) {
                sale(HELIO, LocalDate.of(2025, 9, day), 10_000);
            }

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(105_000, 12, 2, true, false));
        }

        @Test
        void 기준일_계약까지_들어간다() {
            sale(HELIO, LocalDate.of(2026, 10, 25), 100_000);
            sale(HELIO, LocalDate.of(2026, 10, 26), 900_000);

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(100_000, 12, 1, true, true));
        }

        @Test
        void 짝수_건이면_가운데_두_값의_평균을_HALF_UP으로_반올림한다() {
            // 평균 100,002.5. ROUND(double)이면 짝수 쪽인 100,002가 된다
            sale(HELIO, LocalDate.of(2026, 1, 1), 100_000);
            sale(HELIO, LocalDate.of(2026, 1, 2), 100_005);
            assertThat(helioEstimate().amount()).as("12개월").isEqualTo(100_003);

            sale(HELIO, LocalDate.of(2026, 5, 1), 90_000);
            sale(HELIO, LocalDate.of(2026, 5, 2), 200_000);
            sale(HELIO, LocalDate.of(2026, 5, 3), 200_005);
            sale(HELIO, LocalDate.of(2026, 5, 4), 300_000);
            assertThat(helioEstimate().amount()).as("6개월").isEqualTo(200_003);
        }

        @Test
        void 일괄_해제_사라진_거래와_다른_면적_다른_단지는_섞이지_않는다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            rows.trades(HELIO.aptSeq(), LocalDate.of(2026, 5, 2), 10, 50_000);
            rows.trade(HELIO.aptSeq(), LocalDate.of(2026, 5, 3)).amount(900_000).cancelled().insert();
            rows.trade(HELIO.aptSeq(), LocalDate.of(2026, 5, 4)).amount(900_000).missing().insert();
            rows.trade(HELIO.aptSeq(), LocalDate.of(2026, 9, 5)).amount(70_000).area("59.96").insert();
            sale(PARK, LocalDate.of(2026, 9, 6), 130_000);

            assertThat(helioEstimate()).isEqualTo(new PriceEstimate(100_000, 12, 1, true, false));
        }

        @Test
        void 집계_중인_달의_거래가_들어_있으면_표시한다() {
            sale(HELIO, LocalDate.of(2026, 8, 30), 100_000);
            sale(HELIO, LocalDate.of(2026, 8, 31), 100_000);
            assertThat(helioEstimate().provisional()).as("8월까지").isFalse();

            sale(HELIO, LocalDate.of(2026, 9, 1), 100_000);
            assertThat(helioEstimate()).as("9월 1일").isEqualTo(new PriceEstimate(100_000, 6, 3, false, true));
        }

        private PriceEstimate helioEstimate() {
            return service.getEstimate(HELIO, PARK, NO_INPUT).from().estimate();
        }
    }

    @Nested
    class 필요한_돈 {

        @Test
        void 두_집의_예상가와_입력한_금액으로_계산한다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            sale(PARK, LocalDate.of(2026, 5, 1), 150_000);

            MoveEstimate result = service.getEstimate(HELIO, PARK, new MoveBudget(null, null, 30_000, 5_000, 20_000));

            assertThat(result.baseDate()).isEqualTo(LocalDate.of(2026, 10, 25));
            assertThat(result.provisionalFrom()).isEqualTo(YearMonth.of(2026, 9));
            assertThat(result.from()).isEqualTo(new EstimateHome("11710-8865", "헬리오시티", 85,
                    new PriceEstimate(100_000, 12, 1, true, false), 100_000));
            assertThat(result.to()).isEqualTo(new EstimateHome("11710-6266", "파크리오", 85,
                    new PriceEstimate(150_000, 12, 1, true, false), 150_000));
            // 150,000 − 100,000 + 30,000 + 4,500 + 450 + 1,050 + 500 − 5,000 − 20,000
            assertThat(result.cost()).isEqualTo(new MoveCost(4_500, 450, 0, 1_050, 500, 61_500, false, false,
                    MoveCostCalculator.RULE_DATE));
        }

        @Test
        void 직접_입력한_가격이_예상가를_이기고_예상가도_함께_준다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);
            sale(PARK, LocalDate.of(2026, 5, 1), 150_000);

            MoveEstimate result = service.getEstimate(HELIO, PARK, new MoveBudget(130_000, 60_000, 0, 0, 0));

            assertThat(result.from().price()).isEqualTo(130_000);
            assertThat(result.from().estimate().amount()).isEqualTo(100_000);
            assertThat(result.to().price()).isEqualTo(60_000);
            assertThat(result.to().estimate().amount()).isEqualTo(150_000);
            // 세금·보수 구간과 양도세 안내도 입력한 가격을 따른다. 60,000 − 130,000 + 600 + 60 + 240 + 780
            assertThat(result.cost()).isEqualTo(new MoveCost(600, 60, 0, 240, 780, -68_320, true, false,
                    MoveCostCalculator.RULE_DATE));
        }

        @Test
        void 한쪽이라도_가격이_없으면_비용이_없고_입력하면_계산한다() {
            sale(HELIO, LocalDate.of(2026, 5, 1), 100_000);

            assertThat(service.getEstimate(HELIO, PARK, NO_INPUT).cost()).as("목표 집 가격 없음").isNull();
            assertThat(service.getEstimate(PARK, HELIO, NO_INPUT).cost()).as("지금 집 가격 없음").isNull();

            MoveEstimate result = service.getEstimate(HELIO, PARK, new MoveBudget(null, 100_000, 0, 0, 0));
            assertThat(result.to()).isEqualTo(new EstimateHome("11710-6266", "파크리오", 85, null, 100_000));
            assertThat(result.cost().requiredAmount()).isEqualTo(3_000 + 300 + 500 + 500);
        }

        @Test
        void 농특세는_목표_집의_면적으로_정한다() {
            HomeRef helioLarge = new HomeRef(HELIO.aptSeq(), 99);
            rows.trade(HELIO.aptSeq(), LocalDate.of(2026, 5, 1)).amount(100_000).area("99.12").insert();
            MoveBudget prices = new MoveBudget(100_000, 100_000, 0, 0, 0);

            assertThat(service.getEstimate(PARK, helioLarge, prices).cost().ruralTax()).isEqualTo(200);
            assertThat(service.getEstimate(helioLarge, PARK, prices).cost().ruralTax()).isZero();
        }
    }

    @Nested
    class 없는_집 {

        @Test
        void 두_집이_완전히_같으면_잘못된_요청이다() {
            assertThatThrownBy(() -> service.getEstimate(PARK, PARK, NO_INPUT)).isInstanceOf(BadRequestException.class);
        }

        @Test
        void 단지나_그_면적의_유효_거래가_없으면_가격을_입력해도_찾을_수_없다() {
            MoveBudget prices = new MoveBudget(100_000, 100_000, 0, 0, 0);

            assertThatThrownBy(() -> service.getEstimate(PARK, new HomeRef("99999-1", 85), prices))
                    .isInstanceOf(NotFoundException.class).hasMessageContaining("단지가 없습니다");
            assertThatThrownBy(() -> service.getEstimate(HELIO, PARK, prices))
                    .isInstanceOf(NotFoundException.class).hasMessageContaining("유효 거래가 없습니다");
        }
    }

    private void sale(HomeRef home, LocalDate dealDate, int amount) {
        rows.trade(home.aptSeq(), dealDate).amount(amount).insert();
    }
}
