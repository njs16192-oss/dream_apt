package com.dreamapt.simulator;

/**
 * 사용자가 입력한 금액 (ADR 013 ②③). 모두 만원.
 *
 * @param fromPrice 직접 입력한 지금 집 매도가. null이면 예상가를 쓴다
 * @param toPrice   직접 입력한 목표 집 매수가. null이면 예상가를 쓴다
 * @param fromLoan  지금 집에 남은 대출
 * @param cash      내 현금
 * @param loan      새 대출
 */
public record MoveBudget(Integer fromPrice, Integer toPrice, int fromLoan, int cash, int loan) {
}
