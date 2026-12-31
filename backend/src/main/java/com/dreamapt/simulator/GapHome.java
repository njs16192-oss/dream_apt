package com.dreamapt.simulator;

import io.swagger.v3.oas.annotations.media.Schema;

/** 비교하는 집 (응답용) */
@Schema(description = "비교하는 집")
public record GapHome(
        @Schema(description = "단지 ID", example = "11710-8865") String aptSeq,
        @Schema(description = "단지명", example = "헬리오시티") String name,
        @Schema(description = "면적 그룹 (전용면적 정수 반올림, ㎡)", example = "85") int areaGroup) {
}
