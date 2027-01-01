package com.dreamapt.simulator;

import static com.dreamapt.common.ApiDescriptions.BULK_EXCLUDED;
import static com.dreamapt.common.ApiDescriptions.MANWON;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;

/** 갈아타기 시뮬레이터 API (ADR 013). */
@Tag(name = "시뮬레이터", description = "지금 집을 팔고 목표 집으로 옮길 때의 가격 차이와 필요한 돈")
@RestController
@RequestMapping("/api/simulator")
@RequiredArgsConstructor
public class SimulatorController {

    /** 단지 ID:면적 그룹. 면적을 4자리로 묶어 두어 int로 바꿀 때 넘치지 않는다 */
    private static final String HOME = "\\d{5}-\\d+:\\d{1,4}";
    private static final String HOME_MESSAGE = "단지 ID:면적 그룹 형식 (예: 11710-8865:85)";

    /** 금액 상한 1,000억 (만원). 여러 금액을 더해도 int를 넘지 않는다 */
    private static final int MAX_AMOUNT = 10_000_000;

    private final SimulatorService service;

    @Operation(summary = "가격 차이 추이",
            description = "두 집의 분기별 중앙값과 차이(목표 집 − 지금 집). 2020년부터 전체를 준다. " + BULK_EXCLUDED
                    + " 한쪽만 거래가 있는 분기는 다른 쪽과 차이가 null이고, 두 집 모두 거래가 없는 분기는 빠진다. "
                    + "두 집이 같으면 400, 단지가 없거나 그 면적 그룹의 유효 거래(일괄 거래 포함)가 한 번도 없으면 404")
    @GetMapping("/gap")
    public PriceGap gap(
            @Parameter(description = "지금 집 (단지 ID:면적 그룹)", example = "11710-8865:85")
            @RequestParam @Pattern(regexp = HOME, message = HOME_MESSAGE) String from,
            @Parameter(description = "목표 집 (단지 ID:면적 그룹)", example = "11710-6266:85")
            @RequestParam @Pattern(regexp = HOME, message = HOME_MESSAGE) String to) {
        return service.getGap(parse(from), parse(to));
    }

    @Operation(summary = "예상가와 필요한 돈",
            description = "두 집의 예상가와, 지금 집을 팔고 목표 집으로 옮길 때 필요한 돈. 저장하지 않는다. "
                    + "예상가는 최근 6개월 중앙값이고, 3건 미만이면 12개월로 넓힌다. " + BULK_EXCLUDED
                    + " 가격을 직접 입력하면 예상가 대신 그 가격으로 계산한다. "
                    + "한 집이라도 가격이 없으면 cost가 null이다. 400·404 기준은 가격 차이 추이와 같다")
    @GetMapping("/estimate")
    public MoveEstimate estimate(
            @Parameter(description = "지금 집 (단지 ID:면적 그룹)", example = "11710-8865:85")
            @RequestParam @Pattern(regexp = HOME, message = HOME_MESSAGE) String from,
            @Parameter(description = "목표 집 (단지 ID:면적 그룹)", example = "11710-6266:85")
            @RequestParam @Pattern(regexp = HOME, message = HOME_MESSAGE) String to,
            @Parameter(description = "직접 입력한 지금 집 가격. " + MANWON + " 생략하면 예상가")
            @RequestParam(required = false) @Min(1) @Max(MAX_AMOUNT) Integer fromPrice,
            @Parameter(description = "직접 입력한 목표 집 가격. " + MANWON + " 생략하면 예상가")
            @RequestParam(required = false) @Min(1) @Max(MAX_AMOUNT) Integer toPrice,
            @Parameter(description = "지금 집에 남은 대출. " + MANWON)
            @RequestParam(defaultValue = "0") @Min(0) @Max(MAX_AMOUNT) int fromLoan,
            @Parameter(description = "내 현금. " + MANWON)
            @RequestParam(defaultValue = "0") @Min(0) @Max(MAX_AMOUNT) int cash,
            @Parameter(description = "새 대출. " + MANWON)
            @RequestParam(defaultValue = "0") @Min(0) @Max(MAX_AMOUNT) int loan) {
        return service.getEstimate(parse(from), parse(to), new MoveBudget(fromPrice, toPrice, fromLoan, cash, loan));
    }

    /** 형식은 HOME 패턴이 이미 확인했다 */
    private static HomeRef parse(String home) {
        String[] parts = home.split(":");
        return new HomeRef(parts[0], Integer.parseInt(parts[1]));
    }
}
