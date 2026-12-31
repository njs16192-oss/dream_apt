package com.dreamapt.simulator;

/**
 * 필요한 돈 계산의 입력 (ADR 013 ③). 금액은 모두 만원.
 *
 * @param fromPrice 지금 집 매도가
 * @param toPrice   목표 집 매수가
 * @param toArea    목표 집의 면적 그룹 (전용면적 정수 반올림, ㎡)
 * @param fromLoan  지금 집에 남은 대출. 집을 팔면 갚는 돈이다
 * @param cash      내 현금
 * @param loan      새 대출
 */
public record MoveCostInput(int fromPrice, int toPrice, int toArea, int fromLoan, int cash, int loan) {
}
