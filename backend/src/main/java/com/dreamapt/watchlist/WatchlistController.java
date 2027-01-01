package com.dreamapt.watchlist;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.dreamapt.member.LoginMember;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/**
 * 내 관심단지. 회원 id는 URL이 아니라 세션의 로그인 회원에서 꺼낸다.
 * 그래서 URL을 바꿔도 다른 회원의 관심단지에는 닿지 않는다 (IDOR 방지).
 */
@Tag(name = "관심단지", description = "로그인 필요. 로그인하지 않았으면 401. "
        + "PUT·DELETE는 XSRF-TOKEN 쿠키 값을 X-XSRF-TOKEN 헤더로 보내야 한다")
@RestController
@RequestMapping("/api/me/watchlist")
@RequiredArgsConstructor
public class WatchlistController {

    private final WatchlistService service;

    @Operation(summary = "관심단지 목록", description = "최근에 추가한 순서. 최대 " + WatchlistService.MAX_WATCHLIST + "개")
    @GetMapping
    public List<WatchlistItem> watchlist(@AuthenticationPrincipal LoginMember member) {
        return service.findAll(member.getId());
    }

    @Operation(summary = "관심단지 추가",
            description = "목표 면적을 함께 저장할 수 있다. 본문은 없어도 된다. "
                    + "이미 있는 단지면 면적이 왔을 때만 면적을 바꾸고, 면적이 없으면 저장된 면적을 그대로 둔다. "
                    + "없는 단지나 유효 거래가 없는 면적은 404, " + WatchlistService.MAX_WATCHLIST + "개가 이미 차 있으면 409")
    @PutMapping("/{aptSeq}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addToWatchlist(@AuthenticationPrincipal LoginMember member,
            @Parameter(description = "단지 ID", example = "11710-8865") @PathVariable String aptSeq,
            @RequestBody(required = false) WatchlistRequest request) {
        service.add(member.getId(), aptSeq, request == null ? null : request.areaGroup());
    }

    @Operation(summary = "관심단지 해제", description = "목록에 없어도 204")
    @DeleteMapping("/{aptSeq}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeFromWatchlist(@AuthenticationPrincipal LoginMember member,
            @Parameter(description = "단지 ID", example = "11710-8865") @PathVariable String aptSeq) {
        service.remove(member.getId(), aptSeq);
    }
}
