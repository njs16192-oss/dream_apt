package com.dreamapt.home;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** 내 집으로 저장할 단지와 면적. 금액은 받지 않는다. 다른 값이 함께 와도 무시한다 (ADR 013 ⑤) */
public record MemberHomeRequest(
        @Schema(description = "단지 ID", example = "11710-8865") @NotBlank String aptSeq,
        @Schema(description = "면적 그룹 (전용면적을 반올림한 ㎡)", example = "85") @NotNull Integer areaGroup) {
}
