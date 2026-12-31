package com.dreamapt.simulator;

import java.time.Clock;
import java.time.YearMonth;
import java.util.List;

import org.springframework.stereotype.Service;

import com.dreamapt.common.BadRequestException;
import com.dreamapt.common.NotFoundException;
import com.dreamapt.common.ReportingPeriod;
import com.dreamapt.complex.ComplexQueryRepository;
import com.dreamapt.simulator.SimulatorQueryRepository.QuarterRow;

import lombok.RequiredArgsConstructor;

/** 갈아타기 시뮬레이터 (ADR 013). */
@Service
@RequiredArgsConstructor
public class SimulatorService {

    private final SimulatorQueryRepository repository;
    private final ComplexQueryRepository complexRepository;
    private final Clock clock;

    /**
     * 두 집의 분기별 중앙값과 차이(목표 집 − 지금 집), 일괄 거래 제외. 처음부터 기준일이 속한 달까지.
     * 거래가 모두 일괄 거래인 집은 오류가 아니라 중앙값이 비는 집이다.
     */
    public PriceGap getGap(HomeRef from, HomeRef to) {
        if (from.equals(to)) {
            throw new BadRequestException("지금 집과 목표 집이 같습니다");
        }
        GapHome fromHome = findHome(from);
        GapHome toHome = findHome(to);
        ReportingPeriod period = ReportingPeriod.of(clock);
        List<GapQuarter> quarters = repository
                .findQuarterlyPrices(from, to, period.baseMonth().plusMonths(1).atDay(1)).stream()
                .map(row -> toQuarter(row, period))
                .toList();
        return new PriceGap(period.baseDate(), period.provisionalFrom(), fromHome, toHome, quarters);
    }

    private static GapQuarter toQuarter(QuarterRow row, ReportingPeriod period) {
        Integer gap = row.fromMedian() == null || row.toMedian() == null ? null : row.toMedian() - row.fromMedian();
        // 분기의 마지막 달 ≥ provisionalFrom이면 집계 중. 마지막 달이 아직 오지 않은 분기도 여기에 든다
        YearMonth lastMonth = row.startMonth().plusMonths(2);
        boolean provisional = !lastMonth.isBefore(period.provisionalFrom());
        return new GapQuarter(row.startMonth(), row.fromMedian(), row.fromCount(), row.toMedian(), row.toCount(),
                gap, provisional);
    }

    /** 단지가 없거나, 그 단지에 그 면적 그룹의 유효 거래(일괄 거래 포함)가 한 번도 없으면 404 */
    private GapHome findHome(HomeRef home) {
        String name = complexRepository.findComplex(home.aptSeq())
                .orElseThrow(() -> new NotFoundException("단지가 없습니다: " + home.aptSeq()))
                .name();
        if (!complexRepository.existsAreaGroup(home.aptSeq(), home.areaGroup())) {
            throw new NotFoundException(
                    "이 면적의 유효 거래가 없습니다: " + home.aptSeq() + " " + home.areaGroup() + "㎡");
        }
        return new GapHome(home.aptSeq(), name, home.areaGroup());
    }
}
