package com.dreamapt.member;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

/** 탈퇴 확인용 비밀번호. 로그인처럼 형식(8자 이상)은 검사하지 않는다. 틀리면 그냥 틀린 비밀번호다 */
public record WithdrawalRequest(@Schema(example = "password123") @NotBlank String password) {
}
