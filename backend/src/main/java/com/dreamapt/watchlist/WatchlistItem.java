package com.dreamapt.watchlist;

import java.time.OffsetDateTime;

import io.swagger.v3.oas.annotations.media.Schema;

/** 관심단지 목록 한 건 */
@Schema(description = "관심단지")
public record WatchlistItem(
        @Schema(description = "단지 ID", example = "11710-8865") String aptSeq,
        @Schema(description = "단지명", example = "헬리오시티") String name,
        @Schema(description = "시군구 코드 (5자리)", example = "11710") String sggCd,
        @Schema(description = "시군구 이름", example = "송파구") String sggName,
        @Schema(description = "목표 면적 그룹 (전용면적을 반올림한 ㎡). 아직 고르지 않았으면 null",
                example = "85", nullable = true) Integer areaGroup,
        @Schema(description = "관심단지에 추가한 시각") OffsetDateTime addedAt) {
}
