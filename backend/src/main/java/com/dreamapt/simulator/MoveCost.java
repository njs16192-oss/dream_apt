package com.dreamapt.simulator;

import java.time.LocalDate;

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
public record MoveCost(int acquisitionTax, int educationTax, int ruralTax, int buyBrokerage, int sellBrokerage,
        int requiredAmount, boolean capitalGainsTaxNotice, boolean luxuryHomeNotice, LocalDate ruleDate) {
}
