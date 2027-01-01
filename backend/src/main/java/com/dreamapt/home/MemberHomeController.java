package com.dreamapt.home;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.dreamapt.member.LoginMember;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 내 집 (ADR 013 ⑤). 회원 id는 관심단지처럼 URL이 아니라 세션에서 꺼낸다 */
@Tag(name = "내 집", description = "로그인 필요. 로그인하지 않았으면 401. 단지와 면적만 저장하고 금액은 저장하지 않는다. "
        + "PUT·DELETE는 XSRF-TOKEN 쿠키 값을 X-XSRF-TOKEN 헤더로 보내야 한다")
@RestController
@RequestMapping("/api/me/home")
@RequiredArgsConstructor
public class MemberHomeController {

    private final MemberHomeService service;

    @Operation(summary = "내 집 조회", description = "저장하지 않았으면 home이 null")
    @GetMapping
    public MemberHomeResponse myHome(@AuthenticationPrincipal LoginMember member) {
        return new MemberHomeResponse(service.find(member.getId()).orElse(null));
    }

    @Operation(summary = "내 집 저장", description = "회원당 1개. 이미 있으면 바꾼다. 없는 단지나 유효 거래가 없는 면적은 404")
    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveMyHome(@AuthenticationPrincipal LoginMember member,
            @Valid @RequestBody MemberHomeRequest request) {
        service.save(member.getId(), request.aptSeq(), request.areaGroup());
    }

    @Operation(summary = "내 집 삭제", description = "저장한 집이 없어도 204")
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMyHome(@AuthenticationPrincipal LoginMember member) {
        service.delete(member.getId());
    }
}
