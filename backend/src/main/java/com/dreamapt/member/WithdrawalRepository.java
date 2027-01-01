package com.dreamapt.member;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import lombok.RequiredArgsConstructor;

/**
 * 회원 탈퇴의 삭제 SQL.
 * <p>
 * 세션을 Spring Session 저장소의 deleteById로 지우지 않는 이유: 저장소는 자기 트랜잭션(REQUIRES_NEW)을 따로 열어서
 * 회원 삭제가 실패해도 세션 삭제는 되돌아가지 않는다. SQL로 지우면 WithdrawalService의 트랜잭션 하나에 묶인다.
 */
@Repository
@RequiredArgsConstructor
public class WithdrawalRepository {

    // 그 회원의 모든 기기 세션. spring_session_attributes는 FK CASCADE로 함께 지워진다 (V12)
    private static final String DELETE_SESSIONS = """
            DELETE FROM spring_session
            WHERE principal_name = :email
            """;

    // watchlist(V13), notification(V15), member_home(V18)은 FK CASCADE로 함께 지워진다
    private static final String DELETE_MEMBER = """
            DELETE FROM member
            WHERE id = :memberId
            """;

    private final NamedParameterJdbcTemplate jdbc;

    /** @param email DB에 저장된 회원 이메일 (소문자). 세션의 principal_name과 같다 (LoginMember.getUsername) */
    public void deleteSessions(String email) {
        jdbc.update(DELETE_SESSIONS, new MapSqlParameterSource("email", email));
    }

    public void deleteMember(long memberId) {
        jdbc.update(DELETE_MEMBER, new MapSqlParameterSource("memberId", memberId));
    }
}
