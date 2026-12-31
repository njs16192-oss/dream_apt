package com.dreamapt.simulator;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** 금액은 모두 만원. 표의 기대값은 계산기 코드가 아니라 법령의 세율·요율로 손으로 계산한 값이다 (ADR 013 ③). */
class MoveCostCalculatorTest {

    // TODO(재승): 구간 경계(6억, 9억)와 세율 반올림 경계를 채운다
    @ParameterizedTest(name = "매수가 {0}, {1}㎡ → 취득세 {2}, 지방교육세 {3}, 농특세 {4}")
    @CsvSource({
            // 매수가, 면적, 취득세, 지방교육세, 농특세
            "70000, 86, 1169, 117, 140",
            "70000, 85, 1169, 117, 0",
    })
    void 매수가와_면적으로_세금을_계산한다(int toPrice, int toArea, int acquisitionTax, int educationTax, int ruralTax) {
        MoveCost cost = MoveCostCalculator.calculate(new MoveCostInput(100_000, toPrice, toArea, 0, 0, 0));

        assertThat(cost.acquisitionTax()).as("취득세").isEqualTo(acquisitionTax);
        assertThat(cost.educationTax()).as("지방교육세").isEqualTo(educationTax);
        assertThat(cost.ruralTax()).as("농특세").isEqualTo(ruralTax);
    }

    // TODO(재승): 구간 경계(5천만, 2억, 9억, 12억, 15억)와 한도액을 채운다
    @ParameterizedTest(name = "매매가 {0} → 중개보수 {1}")
    @CsvSource({
            // 매매가, 중개보수
            "90000, 450",
    })
    void 중개보수는_살_때와_팔_때_같은_상한요율표를_쓴다(int price, int brokerage) {
        int other = 100_000;

        assertThat(MoveCostCalculator.calculate(new MoveCostInput(other, price, 85, 0, 0, 0)).buyBrokerage())
                .as("살 때").isEqualTo(brokerage);
        assertThat(MoveCostCalculator.calculate(new MoveCostInput(price, other, 85, 0, 0, 0)).sellBrokerage())
                .as("팔 때").isEqualTo(brokerage);
    }

    // TODO(재승): 돈이 남는 경우(음수)와, 반올림한 항목의 합이 총액과 맞는 경우를 채운다
    @ParameterizedTest(name = "매도 {0}, 매수 {1}, {2}㎡, 남은 대출 {3}, 현금 {4}, 새 대출 {5} → 필요한 돈 {6}")
    @CsvSource({
            // 매도가, 매수가, 면적, 남은 대출, 현금, 새 대출, 필요한 돈
            "100000, 150000, 85, 30000, 5000, 30000, 51500",
    })
    void 필요한_돈을_계산한다(int fromPrice, int toPrice, int toArea, int fromLoan, int cash, int loan, int required) {
        MoveCost cost = MoveCostCalculator
                .calculate(new MoveCostInput(fromPrice, toPrice, toArea, fromLoan, cash, loan));

        assertThat(cost.requiredAmount()).isEqualTo(required);
    }

    // TODO(재승): 안내가 켜지는 경계(매도가 12억, 면적 그룹 245·246)를 채운다
    @ParameterizedTest(name = "매도가 {0}, 목표 {1}㎡ → 양도세 안내 {2}, 고급주택 안내 {3}")
    @CsvSource({
            // 매도가, 목표 면적, 양도세 안내, 고급주택 안내
            "100000, 85, false, false",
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
