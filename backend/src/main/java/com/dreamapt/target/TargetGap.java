package com.dreamapt.target;

import com.dreamapt.simulator.PriceEstimate;
import com.dreamapt.simulator.SimulatorQueryRepository.RecentPrices;

/**
 * 내 집과 목표 집의 가격 차이 (ADR 013 ⑧). 만원. 차이는 언제나 목표 집 − 내 집이다.
 *
 * @param gap        지금 차이. 한 집이라도 예상가가 없으면 null
 * @param yearAgoGap 1년 전 같은 6개월의 차이. 비교할 만큼 거래가 없으면 null
 * @param gapChange  지금 차이 − 1년 전 차이. 양수면 목표 집이 내 집에 비해 더 비싸졌다. yearAgoGap이 null이면 null
 */
public record TargetGap(Integer gap, Integer yearAgoGap, Integer gapChange) {

    /** 내 집이나 목표 면적을 정하지 않아 비교할 수 없다 */
    static final TargetGap NONE = new TargetGap(null, null, null);

    /** 예상가는 시뮬레이터와 같은 PriceEstimate.of로 구한다. 두 화면의 차이가 어긋나지 않게 한다 */
    static TargetGap between(RecentPrices home, RecentPrices target) {
        // ① 예상가가 하나라도 없으면 셋 다 null
        PriceEstimate homeNow = PriceEstimate.of(home);
        PriceEstimate targetNow = PriceEstimate.of(target);
        if (homeNow == null || targetNow == null) {
            return NONE;
        }

        // ② gap = 목표 − 내 집
        int gap = targetNow.amount() - homeNow.amount();

        // ③ 건수 네 개 중 하나라도 모자라면 1년 전과 비교하지 않는다.
        //    넷 다 충분하면 예상가가 6개월 중앙값이라, 1년 전 6개월과 같은 길이끼리 비교하게 된다
        if (home.count6() < PriceEstimate.MIN_TRADES
                || target.count6() < PriceEstimate.MIN_TRADES
                || home.yearAgoCount() < PriceEstimate.MIN_TRADES
                || target.yearAgoCount() < PriceEstimate.MIN_TRADES) {
            return new TargetGap(gap, null, null);
        }

        // ④ 1년 전 차이와 그 사이의 변화
        int yearAgoGap = target.yearAgoMedian() - home.yearAgoMedian();
        return new TargetGap(gap, yearAgoGap, gap - yearAgoGap);
    }
}
