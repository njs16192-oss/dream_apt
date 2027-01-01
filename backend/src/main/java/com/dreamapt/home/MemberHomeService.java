package com.dreamapt.home;

import java.util.Optional;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.dreamapt.apt.AptComplexRepository;
import com.dreamapt.common.NotFoundException;
import com.dreamapt.complex.ComplexQueryRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class MemberHomeService {

    private final MemberHomeRepository repository;
    private final AptComplexRepository aptComplexRepository;
    private final ComplexQueryRepository complexQueryRepository;

    @Transactional(readOnly = true)
    public Optional<MemberHome> find(long memberId) {
        return repository.find(memberId);
    }

    /** 이미 저장한 집이 있으면 바꾼다. 면적은 시뮬레이터와 같은 기준(유효 거래가 한 번이라도 있는 면적)으로 확인한다 */
    @Transactional
    public void save(long memberId, String aptSeq, int areaGroup) {
        if (!aptComplexRepository.existsById(aptSeq)) {
            throw new NotFoundException("단지를 찾을 수 없습니다");
        }
        if (!complexQueryRepository.existsAreaGroup(aptSeq, areaGroup)) {
            throw new NotFoundException("이 면적의 유효 거래가 없습니다");
        }
        repository.save(memberId, aptSeq, areaGroup);
    }

    @Transactional
    public void delete(long memberId) {
        repository.delete(memberId);
    }
}
