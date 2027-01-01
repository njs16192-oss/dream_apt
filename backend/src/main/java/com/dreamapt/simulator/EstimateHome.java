package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.MANWON;

import io.swagger.v3.oas.annotations.media.Schema;

/** 비교하는 집과 그 가격 */
@Schema(description = "비교하는 집과 계산에 쓴 가격")
public record EstimateHome(
        @Schema(description = "단지 ID", example = "11710-8865") String aptSeq,
        @Schema(description = "단지명", example = "헬리오시티") String name,
        @Schema(description = "면적 그룹 (전용면적 정수 반올림, ㎡)", example = "85") int areaGroup,
        @Schema(description = "예상가. 가격을 직접 입력해도 준다. 최근 12개월에 거래가 없으면 null", nullable = true)
        PriceEstimate estimate,
        @Schema(description = "계산에 쓴 가격: 직접 입력한 가격, 없으면 예상가. " + MANWON + " 둘 다 없으면 null",
                example = "295000", nullable = true)
        Integer price) {
}
