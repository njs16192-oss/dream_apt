package com.dreamapt.home;

import io.swagger.v3.oas.annotations.media.Schema;

/** 저장하지 않은 것은 오류가 아니므로 404 대신 home이 null인 200으로 답한다 */
@Schema(description = "내 집 조회 결과")
public record MemberHomeResponse(
        @Schema(description = "내 집. 저장하지 않았으면 null", nullable = true) MemberHome home) {
}
