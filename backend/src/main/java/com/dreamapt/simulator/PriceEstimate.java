package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.BULK_EXCLUDED;
import static com.dreamapt.common.ApiDescriptions.MANWON;

import io.swagger.v3.oas.annotations.media.Schema;

/** 예상가와 그 근거 (ADR 013 ②) */
@Schema(description = "예상가와 근거. 최근 유효 거래의 중앙값. " + BULK_EXCLUDED)
public record PriceEstimate(
        @Schema(description = "예상가. " + MANWON, example = "295000") int amount,
        @Schema(description = "거래를 모은 기간 (개월). 최근 6개월에 3건 미만이면 12", example = "6") int months,
        @Schema(description = "그 기간의 유효 거래 수. " + BULK_EXCLUDED, example = "9") int count,
        @Schema(description = "거래 적음. 최근 6개월에 3건 미만이라 12개월로 넓혔다") boolean fewTrades,
        @Schema(description = "집계 중인 달(provisionalFrom부터)의 거래가 들어 있어 값이 바뀔 수 있다") boolean provisional) {
}
