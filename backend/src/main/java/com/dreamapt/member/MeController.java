package com.dreamapt.member;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.logout.LogoutHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.dreamapt.security.AuthRateLimiter;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 로그인한 회원 자신의 정보. 회원 id는 URL이 아니라 세션에서 꺼낸다 */
@Tag(name = "내 정보", description = "로그인 필요. 로그인하지 않았으면 401")
// AuthRateLimiter와 LogoutHandler가 웹 앱에만 있다. 배치 CLI에서는 이 컨트롤러도 뺀다 (docs/troubleshooting.md)
@ConditionalOnWebApplication
@RestController
@RequestMapping("/api/me")
@RequiredArgsConstructor
public class MeController {

    private final WithdrawalService withdrawalService;
    private final AuthRateLimiter rateLimiter;
    private final LogoutHandler logoutHandler;

    @Operation(summary = "내 정보", description = "로그인할 때의 값이다. 권한(role)을 바꾸면 다시 로그인해야 반영된다")
    @GetMapping
    public MeResponse me(@AuthenticationPrincipal LoginMember member) {
        return MeResponse.from(member);
    }

    @Operation(summary = "회원 탈퇴", description = "비밀번호를 다시 확인하고 계정, 내 집, 관심단지, 알림, 모든 기기의 로그인을 지운다. "
            + "되돌릴 수 없다. 비밀번호가 틀리면 400 (401은 로그인하지 않았을 때만)")
    @ApiResponse(responseCode = "429", description = "비밀번호를 여러 번 틀렸거나 같은 IP에서 요청이 많다. 로그인과 횟수를 함께 센다. "
            + "Retry-After 헤더(초)만큼 기다린다",
            headers = @Header(name = HttpHeaders.RETRY_AFTER, description = "다시 시도할 수 있을 때까지의 초",
                    schema = @Schema(type = "integer")),
            content = @Content(mediaType = "application/problem+json"))
    @PostMapping("/withdrawal")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void withdraw(@AuthenticationPrincipal LoginMember member, @Valid @RequestBody WithdrawalRequest request,
            HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        // 훔친 세션으로 비밀번호를 추측하지 못하게 로그인과 같은 한도를 쓴다 (ADR 012 ⑧)
        rateLimiter.checkLogin(httpRequest.getRemoteAddr(), member.getEmail());
        try {
            withdrawalService.withdraw(member.getId(), request.password());
        } catch (WrongPasswordException e) {
            rateLimiter.loginFailed(member.getEmail());
            throw e; // ApiExceptionHandler가 400으로 바꾼다
        }
        rateLimiter.loginSucceeded(member.getEmail());

        // 커밋된 뒤에 부른다 (WithdrawalService.withdraw 설명 참고)
        logoutHandler.logout(httpRequest, httpResponse, SecurityContextHolder.getContext().getAuthentication());
    }
}
