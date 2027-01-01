package com.dreamapt.watchlist;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.dreamapt.apt.AptComplexRepository;
import com.dreamapt.common.ConflictException;
import com.dreamapt.common.NotFoundException;
import com.dreamapt.complex.ComplexQueryRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class WatchlistService {

    static final int MAX_WATCHLIST = 50;

    private final WatchlistRepository watchlistRepository;
    private final AptComplexRepository aptComplexRepository;
    private final ComplexQueryRepository complexQueryRepository;

    /**
     * 이미 있는 단지면 목표 면적만 바꾼다. 면적 없이(null) 오면 저장된 면적을 그대로 둔다.
     * 개수 제한은 새 단지에만 적용한다. 50개가 차 있어도 있는 단지의 면적은 바꿀 수 있다.
     */
    @Transactional
    public void add(long memberId, String aptSeq, Integer areaGroup) {
        if (!aptComplexRepository.existsById(aptSeq)) {
            throw new NotFoundException("단지를 찾을 수 없습니다");
        }
        if (areaGroup != null && !complexQueryRepository.existsAreaGroup(aptSeq, areaGroup)) {
            throw new NotFoundException("이 면적의 유효 거래가 없습니다");
        }
        if (!watchlistRepository.exists(memberId, aptSeq) && watchlistRepository.count(memberId) >= MAX_WATCHLIST) {
            throw new ConflictException("관심단지는 최대 50개까지입니다");
        }
        watchlistRepository.add(memberId, aptSeq, areaGroup);
    }

    @Transactional(readOnly = true)
    public List<WatchlistItem> findAll(long memberId) {
        return watchlistRepository.findAll(memberId);
    }

    @Transactional
    public void remove(long memberId, String aptSeq) {
        watchlistRepository.remove(memberId, aptSeq);
    }
}