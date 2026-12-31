package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.BULK_EXCLUDED;
import static com.dreamapt.common.ApiDescriptions.MANWON;
import static com.dreamapt.common.ApiDescriptions.YEAR_MONTH;

import java.time.YearMonth;

import io.swagger.v3.oas.annotations.media.Schema;

/** 한 분기의 두 집 중앙값과 차이. 일괄 거래 제외 (ADR 013 ①) */
@Schema(description = "한 분기의 두 집 가격과 차이. " + BULK_EXCLUDED)
public record GapQuarter(
        @Schema(description = "분기의 첫 달", type = "string", format = YEAR_MONTH, example = "2026-07")
        YearMonth startMonth,
        @Schema(description = "지금 집의 계약 금액 중앙값. " + MANWON + " 거래가 없으면 null", example = "245000",
                nullable = true)
        Integer fromMedian,
        @Schema(description = "지금 집의 유효 거래 수. " + BULK_EXCLUDED, example = "12") int fromCount,
        @Schema(description = "목표 집의 계약 금액 중앙값. " + MANWON + " 거래가 없으면 null", example = "310000",
                nullable = true)
        Integer toMedian,
        @Schema(description = "목표 집의 유효 거래 수. " + BULK_EXCLUDED, example = "4") int toCount,
        @Schema(description = "차이 = 목표 집 − 지금 집. " + MANWON + " 양수면 목표 집이 더 비싸다. 한쪽이라도 거래가 없으면 null",
                example = "65000", nullable = true)
        Integer gap,
        @Schema(description = "집계 중. 분기의 마지막 달 ≥ provisionalFrom이면 true. 신고·해제가 더 반영되어 값이 바뀔 수 있다")
        boolean provisional) {
}
