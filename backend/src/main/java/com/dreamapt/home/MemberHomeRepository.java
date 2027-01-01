package com.dreamapt.home;

import java.util.Optional;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import lombok.RequiredArgsConstructor;

/** 회원의 내 집 (V18). 회원당 한 행 */
@Repository
@RequiredArgsConstructor
public class MemberHomeRepository {

    // 처음이면 넣고, 이미 있으면 그 행의 단지·면적·저장 시각을 새 값으로 바꾼다
    private static final String SAVE = """
            INSERT INTO member_home (member_id, apt_seq, area_group, updated_at)
            VALUES (:memberId, :aptSeq, :areaGroup, now())
            ON CONFLICT (member_id) DO UPDATE SET
                apt_seq = EXCLUDED.apt_seq
                , area_group = EXCLUDED.area_group
                , updated_at = now()
            """;

    private static final String FIND = """
            SELECT h.apt_seq, c.name, c.sgg_cd, r.sgg_nm, h.area_group
            FROM member_home h
            JOIN apt_complex c ON c.apt_seq = h.apt_seq
            LEFT JOIN region r ON r.sgg_cd = c.sgg_cd
            WHERE h.member_id = :memberId
            """;

    private static final String DELETE = """
            DELETE FROM member_home
            WHERE member_id = :memberId
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public Optional<MemberHome> find(long memberId) {
        return jdbc.query(FIND, new MapSqlParameterSource("memberId", memberId), (rs, i) -> new MemberHome(
                rs.getString("apt_seq"),
                rs.getString("name"),
                rs.getString("sgg_cd"),
                rs.getString("sgg_nm"),
                rs.getInt("area_group"))).stream().findFirst();
    }

    public void save(long memberId, String aptSeq, int areaGroup) {
        jdbc.update(SAVE, new MapSqlParameterSource()
                .addValue("memberId", memberId)
                .addValue("aptSeq", aptSeq)
                .addValue("areaGroup", areaGroup));
    }

    public void delete(long memberId) {
        jdbc.update(DELETE, new MapSqlParameterSource("memberId", memberId));
    }
}
