package com.dreamapt.target;

import static com.dreamapt.common.ApiDescriptions.YEAR_MONTH;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;

/** 내 집과 모든 목표 단지의 가격 비교 (ADR 013 ⑧) */
@Schema(description = "내 집과 목표 단지들의 가격 비교")
public record TargetComparison(
        @Schema(description = "기준일 (서울 날짜)", example = "2026-10-25") LocalDate baseDate,
        @Schema(description = "이 달부터 집계 중", type = "string", format = YEAR_MONTH, example = "2026-09")
        YearMonth provisionalFrom,
        @Schema(description = "내 집. 저장하지 않았으면 null이고, 이때 목표 단지의 차이도 모두 null", nullable = true)
        TargetHome home,
        @Schema(description = "목표 단지. 관심단지에 최근에 추가한 순서") List<TargetItem> targets) {
}
