package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.BULK_EXCLUDED;
import static com.dreamapt.common.ApiDescriptions.MANWON;

import com.dreamapt.simulator.SimulatorQueryRepository.RecentPrices;

import io.swagger.v3.oas.annotations.media.Schema;

/** 예상가와 그 근거 (ADR 013 ②) */
@Schema(description = "예상가와 근거. 최근 유효 거래의 중앙값. " + BULK_EXCLUDED)
public record PriceEstimate(
        @Schema(description = "예상가. " + MANWON, example = "295000") int amount,
        @Schema(description = "거래를 모은 기간 (개월). 최근 6개월에 3건 미만이면 12", example = "6") int months,
        @Schema(description = "그 기간의 유효 거래 수. " + BULK_EXCLUDED, example = "9") int count,
        @Schema(description = "거래 적음. 최근 6개월에 3건 미만이라 12개월로 넓혔다") boolean fewTrades,
        @Schema(description = "집계 중인 달(provisionalFrom부터)의 거래가 들어 있어 값이 바뀔 수 있다") boolean provisional) {

    /** 최근 6개월 거래가 이보다 적으면 12개월로 넓힌다 (ADR 013 ②) */
    public static final int MIN_TRADES = 3;

    /** 최근 6개월 중앙값. 3건 미만이면 12개월로 넓히고, 그래도 거래가 없으면 null */
    public static PriceEstimate of(RecentPrices recent) {
        // 집계 중인 달은 늘 최근 6개월 안이라, 어느 기간을 쓰든 집계 중 거래 수는 같다
        boolean provisional = recent.provisionalCount() > 0;
        if (recent.count6() >= MIN_TRADES) {
            return new PriceEstimate(recent.median6(), 6, recent.count6(), false, provisional);
        }
        if (recent.count12() == 0) {
            return null;
        }
        return new PriceEstimate(recent.median12(), 12, recent.count12(), true, provisional);
    }
}
