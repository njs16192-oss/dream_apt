package com.dreamapt.home;

import io.swagger.v3.oas.annotations.media.Schema;

/** 회원의 내 집. 단지와 면적만 저장하고 금액은 저장하지 않는다 (ADR 013 ⑤) */
@Schema(description = "내 집")
public record MemberHome(
        @Schema(description = "단지 ID", example = "11710-8865") String aptSeq,
        @Schema(description = "단지명", example = "헬리오시티") String name,
        @Schema(description = "시군구 코드 (5자리)", example = "11710") String sggCd,
        @Schema(description = "시군구 이름", example = "송파구") String sggName,
        @Schema(description = "면적 그룹 (전용면적을 반올림한 ㎡)", example = "85") int areaGroup) {
}
