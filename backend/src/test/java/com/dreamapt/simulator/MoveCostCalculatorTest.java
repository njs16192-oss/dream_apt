package com.dreamapt.simulator;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** 금액은 모두 만원. 표의 기대값은 계산기 코드가 아니라 법령의 세율·요율로 손으로 계산한 값이다 (ADR 013 ③). */
class MoveCostCalculatorTest {

    @ParameterizedTest(name = "매수가 {0}, {1}㎡ → 취득세 {2}, 지방교육세 {3}, 농특세 {4}")
    @CsvSource({
            // 매수가, 면적, 취득세, 지방교육세, 농특세
            // 6억 이하 1%. 504.5 → 505. 지방교육세는 50.45 → 50 (반올림한 505로 구하면 51)
            "50450, 86, 505, 50, 101",
            "60000, 85, 600, 60, 0",
            // 세율 반올림 경계: 0.010049 → 0.0100, 0.01005 → 0.0101
            "60074, 85, 601, 60, 0",
            "60075, 85, 607, 61, 0",
            // 세율 0.0102. 지방교육세는 61.48 → 61 (반올림한 취득세 615로 구하면 62)
            "60274, 85, 615, 61, 0",
            // 세율 0.016667 → 0.0167. 농특세는 면적 그룹 86부터
            "70000, 85, 1169, 117, 0",
            "70000, 86, 1169, 117, 140",
            // 9억까지 계산식(3%), 넘으면 3% 고정
            "90000, 85, 2700, 270, 0",
            "100000, 85, 3000, 300, 0",
    })
    void 매수가와_면적으로_세금을_계산한다(int toPrice, int toArea, int acquisitionTax, int educationTax, int ruralTax) {
        MoveCost cost = MoveCostCalculator.calculate(new MoveCostInput(100_000, toPrice, toArea, 0, 0, 0));

        assertThat(cost.acquisitionTax()).as("취득세").isEqualTo(acquisitionTax);
        assertThat(cost.educationTax()).as("지방교육세").isEqualTo(educationTax);
        assertThat(cost.ruralTax()).as("농특세").isEqualTo(ruralTax);
    }

    @ParameterizedTest(name = "매매가 {0} → 중개보수 {1}")
    @CsvSource({
            // 매매가, 중개보수
            // 5천만 미만 0.6%, 한도 25 (29.99 → 25)
            "3000, 18",
            "4999, 25",
            // 2억 미만 0.5%, 한도 80 (100 → 80)
            "5100, 26",
            "19999, 80",
            // 9억 미만 0.4%
            "20000, 80",
            "20125, 81",
            "89999, 360",
            // 12억 미만 0.5%
            "90000, 450",
            "119999, 600",
            // 15억 미만 0.6%
            "120000, 720",
            "149999, 900",
            // 15억 이상 0.7%
            "150000, 1050",
    })
    void 중개보수는_살_때와_팔_때_같은_상한요율표를_쓴다(int price, int brokerage) {
        int other = 100_000;

        assertThat(MoveCostCalculator.calculate(new MoveCostInput(other, price, 85, 0, 0, 0)).buyBrokerage())
                .as("살 때").isEqualTo(brokerage);
        assertThat(MoveCostCalculator.calculate(new MoveCostInput(price, other, 85, 0, 0, 0)).sellBrokerage())
                .as("팔 때").isEqualTo(brokerage);
    }

    @ParameterizedTest(name = "매도 {0}, 매수 {1}, {2}㎡, 남은 대출 {3}, 현금 {4}, 새 대출 {5} → 필요한 돈 {6}")
    @CsvSource({
            // 매도가, 매수가, 면적, 남은 대출, 현금, 새 대출, 필요한 돈
            "100000, 150000, 85, 30000, 5000, 30000, 51500",
            // 돈이 남으면 음수
            "150000, 100000, 85, 0, 5000, 0, -50150",
            // 반올림한 항목의 합 505 + 50 + 101 + 202 + 202 (반올림 전에 더하면 1059)
            "50450, 50450, 86, 0, 0, 0, 1060",
    })
    void 필요한_돈을_계산한다(int fromPrice, int toPrice, int toArea, int fromLoan, int cash, int loan, int required) {
        MoveCost cost = MoveCostCalculator
                .calculate(new MoveCostInput(fromPrice, toPrice, toArea, fromLoan, cash, loan));

        assertThat(cost.requiredAmount()).isEqualTo(required);
    }

    @ParameterizedTest(name = "매도가 {0}, 목표 {1}㎡ → 양도세 안내 {2}, 고급주택 안내 {3}")
    @CsvSource({
            // 매도가, 목표 면적, 양도세 안내, 고급주택 안내
            "100000, 85, false, false",
            // 12억, 245㎡까지는 안내하지 않는다
            "120000, 245, false, false",
            "120001, 245, true, false",
            "120000, 246, false, true",
    })
    void 계산하지_않는_세금은_안내한다(int fromPrice, int toArea, boolean capitalGains, boolean luxury) {
        MoveCost cost = MoveCostCalculator.calculate(new MoveCostInput(fromPrice, 100_000, toArea, 0, 0, 0));

        assertThat(cost.capitalGainsTaxNotice()).as("양도세 안내").isEqualTo(capitalGains);
        assertThat(cost.luxuryHomeNotice()).as("고급주택 안내").isEqualTo(luxury);
    }

    @Test
    void 규칙_기준일을_결과에_싣는다() {
        assertThat(MoveCostCalculator.calculate(new MoveCostInput(100_000, 100_000, 85, 0, 0, 0)).ruleDate())
                .isEqualTo(LocalDate.of(2027, 1, 1));
    }
}
