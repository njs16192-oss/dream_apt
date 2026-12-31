package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.YEAR_MONTH;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;

/** 두 집의 분기별 가격 차이 추이 (ADR 013 ①) */
@Schema(description = "두 집의 분기별 가격 차이 추이")
public record PriceGap(
        @Schema(description = "기준일 (서울 날짜)", example = "2026-10-25") LocalDate baseDate,
        @Schema(description = "이 달부터 집계 중", type = "string", format = YEAR_MONTH, example = "2026-09")
        YearMonth provisionalFrom,
        @Schema(description = "지금 집") GapHome from,
        @Schema(description = "목표 집") GapHome to,
        @Schema(description = "분기 오름차순. 두 집 모두 거래가 없는 분기는 없다") List<GapQuarter> quarters) {
}
