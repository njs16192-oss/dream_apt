package com.dreamapt.target;

import static com.dreamapt.common.ApiDescriptions.MANWON;

import com.dreamapt.simulator.PriceEstimate;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "목표 단지(관심단지) 하나와 내 집의 가격 비교. 차이는 언제나 목표 집 − 내 집이다")
public record TargetItem(
        @Schema(description = "단지 ID", example = "11710-6266") String aptSeq,
        @Schema(description = "단지명", example = "파크리오") String name,
        @Schema(description = "시군구 이름", example = "송파구") String sggName,
        @Schema(description = "목표 면적 그룹 (전용면적을 반올림한 ㎡). 아직 고르지 않았으면 null", example = "85",
                nullable = true)
        Integer areaGroup,
        @Schema(description = "예상가. 시뮬레이터와 같은 값이다. 목표 면적이 없거나 최근 12개월에 거래가 없으면 null",
                nullable = true)
        PriceEstimate estimate,
        @Schema(description = "지금 차이 = 목표 집 예상가 − 내 집 예상가. " + MANWON
                + " 양수면 목표 집이 더 비싸다. 내 집, 목표 면적, 예상가 중 하나라도 없으면 null",
                example = "32000", nullable = true)
        Integer gap,
        @Schema(description = "1년 전 차이 = 1년 전 같은 6개월의 목표 집 중앙값 − 내 집 중앙값. " + MANWON
                + " 두 집의 최근 6개월과 1년 전 6개월 거래가 모두 3건 이상일 때만 있고, 아니면 null",
                example = "27000", nullable = true)
        Integer yearAgoGap,
        @Schema(description = "지금 차이 − 1년 전 차이. " + MANWON + " 양수면 목표 집이 내 집에 비해 더 비싸졌고, "
                + "음수면 더 싸졌다. 차이의 크기가 커졌다는 뜻이 아니다 (−30000 → −10000도 양수). "
                + "yearAgoGap이 null이면 null",
                example = "5000", nullable = true)
        Integer gapChange) {
}
