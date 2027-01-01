package com.dreamapt.watchlist;

import io.swagger.v3.oas.annotations.media.Schema;

/** 관심단지에 함께 저장할 목표 면적. 금액은 받지 않는다. 다른 값이 함께 와도 무시한다 (ADR 013 ⑤) */
public record WatchlistRequest(
        @Schema(description = "목표 면적 그룹 (전용면적을 반올림한 ㎡). null이면 이미 저장된 면적을 그대로 둔다",
                example = "85", nullable = true) Integer areaGroup) {
}
