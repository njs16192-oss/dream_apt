package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.MANWON;

import java.time.LocalDate;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * 필요한 돈 계산의 결과 (ADR 013 ③). 금액은 모두 만원이고, 항목마다 만원으로 반올림(HALF_UP)한 값이다.
 *
 * @param acquisitionTax         취득세
 * @param educationTax           지방교육세
 * @param ruralTax               농어촌특별세. 목표 집이 85㎡ 이하면 0
 * @param buyBrokerage           살 때 중개보수 (상한, 부가세 별도)
 * @param sellBrokerage          팔 때 중개보수 (상한, 부가세 별도)
 * @param requiredAmount         필요한 돈. 양수면 부족한 돈, 음수면 남는 돈. 위의 반올림한 항목을 더해서 화면의 합계와 맞는다
 * @param capitalGainsTaxNotice  매도가가 12억을 넘어 양도세가 생길 수 있음
 * @param luxuryHomeNotice       목표 집이 245㎡를 넘어 고급주택 취득세 중과가 붙을 수 있음
 * @param ruleDate               세율·요율을 원문과 맞춘 날
 */
@Schema(description = "비용과 필요한 돈. 항목마다 만원으로 반올림(HALF_UP)한다")
public record MoveCost(
        @Schema(description = "취득세. 일시적 2주택을 가정한 일반세율. " + MANWON, example = "4500") int acquisitionTax,
        @Schema(description = "지방교육세. " + MANWON, example = "450") int educationTax,
        @Schema(description = "농어촌특별세. 면적 그룹 85 이하면 0. " + MANWON, example = "0") int ruralTax,
        @Schema(description = "살 때 중개보수 상한. 부가세 별도. " + MANWON, example = "1050") int buyBrokerage,
        @Schema(description = "팔 때 중개보수 상한. 부가세 별도. " + MANWON, example = "500") int sellBrokerage,
        @Schema(description = "필요한 돈 = 목표 집 가격 − 지금 집 가격 + 남은 대출 + 세금 + 중개보수 − 내 현금 − 새 대출. "
                + MANWON + " 양수면 부족한 돈, 음수면 남는 돈", example = "61500") int requiredAmount,
        @Schema(description = "지금 집 가격이 12억을 넘어 양도세가 생길 수 있다. 금액에는 들어 있지 않다")
        boolean capitalGainsTaxNotice,
        @Schema(description = "목표 집이 245㎡를 넘어 고급주택 취득세 중과가 붙을 수 있다. 금액에는 들어 있지 않다")
        boolean luxuryHomeNotice,
        @Schema(description = "세율·요율을 원문과 맞춘 날", example = "2027-01-01") LocalDate ruleDate) {
}
