package com.dreamapt.target;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.dreamapt.common.ReportingPeriod;
import com.dreamapt.home.MemberHome;
import com.dreamapt.home.MemberHomeRepository;
import com.dreamapt.simulator.HomeRef;
import com.dreamapt.simulator.PriceEstimate;
import com.dreamapt.simulator.SimulatorQueryRepository;
import com.dreamapt.simulator.SimulatorQueryRepository.RecentPrices;
import com.dreamapt.watchlist.WatchlistItem;
import com.dreamapt.watchlist.WatchlistRepository;

import lombok.RequiredArgsConstructor;

/** 내 집과 관심단지(목표 단지)의 가격 비교. 가격은 조회할 때마다 계산하고 저장하지 않는다 (ADR 013 ⑤⑧) */
@Service
@RequiredArgsConstructor
public class TargetService {

    private final MemberHomeRepository homeRepository;
    private final WatchlistRepository watchlistRepository;
    private final SimulatorQueryRepository priceRepository;
    private final Clock clock;

    @Transactional(readOnly = true)
    public TargetComparison compare(long memberId) {
        MemberHome home = homeRepository.find(memberId).orElse(null);
        List<WatchlistItem> items = watchlistRepository.findAll(memberId);
        ReportingPeriod period = ReportingPeriod.of(clock);
        Map<HomeRef, RecentPrices> prices = priceRepository.findRecentPrices(homesOf(home, items), period.baseDate(),
                period.provisionalFrom().atDay(1));

        RecentPrices homePrices = home == null ? null : prices.get(new HomeRef(home.aptSeq(), home.areaGroup()));
        TargetHome targetHome = home == null ? null
                : new TargetHome(home.aptSeq(), home.name(), home.sggName(), home.areaGroup(),
                        PriceEstimate.of(homePrices));
        List<TargetItem> targets = items.stream()
                .map(item -> toTarget(item, homePrices, item.areaGroup() == null ? null
                        : prices.get(new HomeRef(item.aptSeq(), item.areaGroup()))))
                .toList();
        return new TargetComparison(period.baseDate(), period.provisionalFrom(), targetHome, targets);
    }

    private static List<HomeRef> homesOf(MemberHome home, List<WatchlistItem> items) {
        List<HomeRef> homes = new ArrayList<>();
        if (home != null) {
            homes.add(new HomeRef(home.aptSeq(), home.areaGroup()));
        }
        items.stream().filter(item -> item.areaGroup() != null)
                .forEach(item -> homes.add(new HomeRef(item.aptSeq(), item.areaGroup())));
        return homes;
    }

    private static TargetItem toTarget(WatchlistItem item, RecentPrices home, RecentPrices target) {
        TargetGap gap = home == null || target == null ? TargetGap.NONE : TargetGap.between(home, target);
        return new TargetItem(item.aptSeq(), item.name(), item.sggName(), item.areaGroup(),
                target == null ? null : PriceEstimate.of(target), gap.gap(), gap.yearAgoGap(), gap.gapChange());
    }
}
