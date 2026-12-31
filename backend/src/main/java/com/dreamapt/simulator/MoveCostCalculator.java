package com.dreamapt.simulator;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;

/**
 * 갈아탈 때 필요한 돈 계산 (ADR 013 ③④). 세율·요율은 여기 한 곳에만 둔다.
 * DB도 시계도 보지 않는 순수 함수라, 같은 입력이면 늘 같은 결과가 나온다.
 *
 * <p>1주택자가 갈아타는 경우(일시적 2주택, 기존 집을 기한 안에 판다고 가정)의 일반세율이다.
 */
public final class MoveCostCalculator {

    /** 규칙 기준일: 아래 숫자를 원문과 맞춘 날. 숫자를 고치면 같이 고친다 */
    public static final LocalDate RULE_DATE = LocalDate.of(2027, 1, 1);

    private static final BigDecimal EDUCATION_TAX_RATIO = new BigDecimal("0.1");   // 취득세율 × 50% × 20%
    private static final BigDecimal RURAL_TAX_RATE = new BigDecimal("0.002");
    private static final int RURAL_TAX_MIN_AREA = 86;        // 85㎡ 초과 = 면적 그룹 86 이상
    private static final int LUXURY_MIN_AREA = 246;          // 245㎡ 초과 = 면적 그룹 246 이상
    private static final int CAPITAL_GAINS_THRESHOLD = 120_000;  // 12억 초과

    private MoveCostCalculator() {
    }

    // 취득세 (지방세법 제11조제1항제8호). 구간 경계는 "이하"다
    //   6억 이하 1% / 6억 초과 9억 이하 (가액 × 2/3억 − 3) × 1/100 / 9억 초과 3%
    //   가운데 구간의 세율은 소수점 이하 다섯째 자리에서 반올림해 넷째 자리까지 (7억 → 0.0167)
    // 지방교육세 = 가액 × 취득세율 × 50% × 20%  (지방세법 제151조)
    // 농어촌특별세 = 가액 × 0.2%, 면적 그룹 86 이상만 (농어촌특별세법 제4조·제5조)
    // 중개보수 상한 (서울 조례 별표 1). 구간 경계는 "미만"이다. 한도액이 있는 구간은 둘 중 작은 값
    // 필요한 돈 = 목표 매수가 − 매도가 + 남은 대출 + 세금 + 중개보수(살 때·팔 때) − 현금 − 새 대출
    // 항목마다 만원으로 HALF_UP 반올림한다. 가액 × 세율은 BigDecimal로 계산한다
    public static MoveCost calculate(MoveCostInput input) {
        long price = input.toPrice();
        BigDecimal rate = acquisitionRate(price);

        int acquisitionTax = won(price, rate);
        int educationTax = won(price, rate.multiply(EDUCATION_TAX_RATIO));
        int ruralTax = input.toArea() >= RURAL_TAX_MIN_AREA ? won(price, RURAL_TAX_RATE) : 0;
        int buyBrokerage = brokerage(input.toPrice());
        int sellBrokerage = brokerage(input.fromPrice());

        long required = (long) input.toPrice() - input.fromPrice() + input.fromLoan()
                + acquisitionTax + educationTax + ruralTax
                + buyBrokerage + sellBrokerage
                - input.cash() - input.loan();

        boolean capitalGainsTaxNotice = input.fromPrice() > CAPITAL_GAINS_THRESHOLD;
        boolean luxuryHomeNotice = input.toArea() >= LUXURY_MIN_AREA;

        return new MoveCost(acquisitionTax, educationTax, ruralTax,
                buyBrokerage, sellBrokerage,
                Math.toIntExact(required), capitalGainsTaxNotice, luxuryHomeNotice,
                RULE_DATE);
    }

    /** 취득세율. price = 만원 */
    private static BigDecimal acquisitionRate(long price) {
        if (price <= 60_000) return new BigDecimal("0.01");
        if (price > 90_000) return new BigDecimal("0.03");
        return BigDecimal.valueOf(price * 2 - 90_000).divide(BigDecimal.valueOf(3_000_000), 4, RoundingMode.HALF_UP);
    }

    /** 매매 중개보수 상한 (만원). 구간 경계는 "미만" */
    private static int brokerage(long price) {
        if (price < 5_000)   return Math.min(won(price, new BigDecimal("0.006")), 25);  // 5천만 미만 0.6%, 한도 25만
        if (price < 20_000)  return Math.min(won(price, new BigDecimal("0.005")), 80);  // 2억 미만 0.5%, 한도 80만
        if (price < 90_000)  return won(price, new BigDecimal("0.004"));                // 9억 미만 0.4%
        if (price < 120_000) return won(price, new BigDecimal("0.005"));                // 12억 미만 0.5%
        if (price < 150_000) return won(price, new BigDecimal("0.006"));                // 15억 미만 0.6%
        return won(price, new BigDecimal("0.007"));                                     // 15억 이상 0.7%
    }

    /** 가격 × 비율을 만원으로 반올림. int를 넘으면 조용히 틀리지 않고 오류를 낸다 */
    private static int won(long price, BigDecimal rate) {
        return BigDecimal.valueOf(price).multiply(rate).setScale(0, RoundingMode.HALF_UP).intValueExact();
    }
}
