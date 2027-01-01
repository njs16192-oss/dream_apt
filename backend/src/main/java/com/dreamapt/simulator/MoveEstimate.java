package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.YEAR_MONTH;

import java.time.LocalDate;
import java.time.YearMonth;

import io.swagger.v3.oas.annotations.media.Schema;

/** 예상가와 갈아탈 때 필요한 돈 (ADR 013 ②③) */
@Schema(description = "두 집의 예상가와 갈아탈 때 필요한 돈")
public record MoveEstimate(
        @Schema(description = "기준일 (서울 날짜)", example = "2026-10-25") LocalDate baseDate,
        @Schema(description = "이 달부터 집계 중", type = "string", format = YEAR_MONTH, example = "2026-09")
        YearMonth provisionalFrom,
        @Schema(description = "지금 집") EstimateHome from,
        @Schema(description = "목표 집") EstimateHome to,
        @Schema(description = "비용과 필요한 돈. 한 집이라도 가격이 없으면 null", nullable = true) MoveCost cost) {
}
