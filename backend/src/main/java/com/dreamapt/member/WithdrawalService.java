package com.dreamapt.member;

import java.util.Optional;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class WithdrawalService {

    private final MemberRepository memberRepository;
    private final PasswordEncoder passwordEncoder;
    private final WithdrawalRepository withdrawalRepository;

    /**
     * 비밀번호를 확인하고 회원과 모든 기기의 세션을 지운다. 하나라도 실패하면 모두 되돌린다.
     * 지금 요청의 세션 무효화(LogoutHandler)는 이 트랜잭션이 커밋된 뒤에 부른다. 안에서 부르면 Spring Session이
     * 새 트랜잭션을 열고, 여기서 잠근 세션 행을 기다리느라 요청이 멈춘다.
     *
     * @throws WrongPasswordException 비밀번호가 틀리면. 아무것도 지우지 않는다
     */
    @Transactional
    public void withdraw(long memberId, String rawPassword) {
        Optional<Member> found = memberRepository.findById(memberId);
        if (found.isEmpty()) {
            return; // 다른 요청이 먼저 탈퇴시켰다. 지울 것이 없으므로 성공으로 본다
        }
        Member member = found.get();
        if (!passwordEncoder.matches(rawPassword, member.getPasswordHash())) {
            throw new WrongPasswordException();
        }
        // 세션을 찾는 이메일은 로그인 세션의 값이 아니라 방금 DB에서 읽은 값을 쓴다
        withdrawalRepository.deleteSessions(member.getEmail());
        withdrawalRepository.deleteMember(member.getId());
    }
}
