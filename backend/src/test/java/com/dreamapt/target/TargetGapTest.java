package com.dreamapt.target;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.dreamapt.simulator.SimulatorQueryRepository.RecentPrices;

/** 차이는 목표 집 − 내 집. gapChange 양수는 "벌어짐"이 아니라 "목표 집이 내 집에 비해 더 비싸짐"이다 (ADR 013 ⑧) */
class TargetGapTest {

    @ParameterizedTest(name = "{0}: 내 집 {1}←{2}, 목표 {3}←{4} → 차이 {5}, 1년 전 {6}, 변화 {7}")
    @CsvSource({
            // 이름, 내 집 지금, 내 집 1년 전, 목표 지금, 목표 1년 전, gap, yearAgoGap, gapChange
            "양수에서 더 큰 양수, 100000, 90000, 150000, 120000, 50000, 30000, 20000",
            "양수에서 더 작은 양수, 100000, 80000, 120000, 130000, 20000, 50000, -30000",
            "음수에서 음수 (목표가 더 비싸짐), 100000, 100000, 90000, 70000, -10000, -30000, 20000",
            "음수에서 음수 (목표가 더 싸짐), 100000, 100000, 60000, 90000, -40000, -10000, -30000",
            "음수에서 양수, 100000, 100000, 120000, 70000, 20000, -30000, 50000",
            "양수에서 음수, 100000, 100000, 70000, 120000, -30000, 20000, -50000",
            "그대로, 100000, 80000, 130000, 110000, 30000, 30000, 0",
            "지금 차이가 0, 100000, 100000, 100000, 120000, 0, 20000, -20000",
            "1년 전 차이가 0, 100000, 90000, 120000, 90000, 20000, 0, 20000",
    })
    void 네_칸이_모두_3건이면_1년_전과_비교한다(String name, int homeNow, int homeYearAgo, int targetNow,
            int targetYearAgo, int gap, int yearAgoGap, int gapChange) {
        // 12개월 중앙값(1)은 쓰이지 않아야 한다
        RecentPrices home = new RecentPrices(homeNow, 3, 1, 4, 0, homeYearAgo, 3);
        RecentPrices target = new RecentPrices(targetNow, 3, 1, 4, 0, targetYearAgo, 3);

        assertThat(TargetGap.between(home, target)).isEqualTo(new TargetGap(gap, yearAgoGap, gapChange));
    }

    @ParameterizedTest(name = "내 집 {0}건·1년 전 {1}건, 목표 {2}건·1년 전 {3}건 → 차이 {4}")
    @CsvSource({
            // 최근 6개월이 2건이면 예상가는 12개월 중앙값(내 집 105,000, 목표 160,000)이다
            "2, 3, 3, 3, 45000",
            "3, 2, 3, 3, 50000",
            "3, 3, 2, 3, 60000",
            "3, 3, 3, 2, 50000",
            "2, 0, 2, 0, 55000",
    })
    void 네_칸_중_하나라도_2건이면_1년_전_비교만_비운다(int homeCount, int homeYearAgoCount, int targetCount,
            int targetYearAgoCount, int gap) {
        RecentPrices home = new RecentPrices(100_000, homeCount, 105_000, 8, 0,
                homeYearAgoCount == 0 ? null : 90_000, homeYearAgoCount);
        RecentPrices target = new RecentPrices(150_000, targetCount, 160_000, 8, 0,
                targetYearAgoCount == 0 ? null : 120_000, targetYearAgoCount);

        assertThat(TargetGap.between(home, target)).isEqualTo(new TargetGap(gap, null, null));
    }

    @Test
    void 한_집이라도_최근_12개월_거래가_없으면_모두_비운다() {
        RecentPrices none = new RecentPrices(null, 0, null, 0, 0, 90_000, 5);
        RecentPrices enough = new RecentPrices(100_000, 3, 100_000, 3, 0, 90_000, 3);

        assertThat(TargetGap.between(none, enough)).isEqualTo(TargetGap.NONE);
        assertThat(TargetGap.between(enough, none)).isEqualTo(TargetGap.NONE);
        assertThat(TargetGap.between(none, none)).isEqualTo(TargetGap.NONE);
    }
}
