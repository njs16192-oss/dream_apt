package com.dreamapt.target;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.dreamapt.member.LoginMember;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** 내 집과 목표 단지 비교 (ADR 013 ⑧). 회원 id는 URL이 아니라 세션에서 꺼낸다 */
@Tag(name = "목표 단지 비교", description = "로그인 필요. 로그인하지 않았으면 401")
@RestController
@RequestMapping("/api/me/targets")
@RequiredArgsConstructor
public class TargetController {

    private final TargetService service;

    @Operation(summary = "내 집과 목표 단지들의 가격 비교",
            description = "관심단지 전체를 한 번에 준다. 예상가는 시뮬레이터와 같다. "
                    + "차이는 언제나 목표 집 − 내 집이고, 조회할 때마다 계산한다. 저장하지 않는다")
    @GetMapping
    public TargetComparison targets(@AuthenticationPrincipal LoginMember member) {
        return service.compare(member.getId());
    }
}
