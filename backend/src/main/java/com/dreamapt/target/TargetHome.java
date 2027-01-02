package com.dreamapt.target;

import com.dreamapt.simulator.PriceEstimate;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "내 집과 예상가")
public record TargetHome(
        @Schema(description = "단지 ID", example = "11710-8865") String aptSeq,
        @Schema(description = "단지명", example = "헬리오시티") String name,
        @Schema(description = "시군구 이름", example = "송파구") String sggName,
        @Schema(description = "면적 그룹 (전용면적을 반올림한 ㎡)", example = "85") int areaGroup,
        @Schema(description = "예상가. 시뮬레이터와 같은 값이다. 최근 12개월에 거래가 없으면 null", nullable = true)
        PriceEstimate estimate) {
}
