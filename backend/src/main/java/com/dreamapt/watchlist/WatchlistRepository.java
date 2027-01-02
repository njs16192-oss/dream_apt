package com.dreamapt.watchlist;

import java.sql.Types;
import java.time.OffsetDateTime;
import java.util.List;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import lombok.RequiredArgsConstructor;

/** 관심단지. PK가 (member_id, apt_seq) 두 컬럼이라 JPA 대신 SQL로 다룬다 */
@Repository
@RequiredArgsConstructor
public class WatchlistRepository {

    // 이미 있는 단지면 면적이 왔을 때만 바꾸고, null이면 저장된 면적을 그대로 둔다 (COALESCE).
    // created_at은 바꾸지 않는다 → PUT을 여러 번 보내도 결과가 같다
    private static final String ADD = """
            INSERT INTO watchlist (member_id, apt_seq, area_group, created_at)
            VALUES (:memberId, :aptSeq, :areaGroup, now())
            ON CONFLICT (member_id, apt_seq) DO UPDATE SET
                area_group = COALESCE(EXCLUDED.area_group, watchlist.area_group)
            """;

    private static final String REMOVE = """
            DELETE FROM watchlist
            WHERE member_id = :memberId AND apt_seq = :aptSeq
            """;

    private static final String COUNT = """
            SELECT COUNT(*) FROM watchlist
            WHERE member_id = :memberId
            """;

    private static final String EXISTS = """
            SELECT EXISTS (
                SELECT 1 FROM watchlist
                WHERE member_id = :memberId AND apt_seq = :aptSeq
            )
            """;

    // 최근 추가순
    private static final String FIND_ALL = """
            SELECT w.apt_seq, c.name, c.sgg_cd, r.sgg_nm, w.area_group, w.created_at
            FROM watchlist w
            JOIN apt_complex c ON c.apt_seq = w.apt_seq
            LEFT JOIN region r ON r.sgg_cd = c.sgg_cd
            WHERE w.member_id = :memberId
            ORDER BY w.created_at DESC, w.apt_seq
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public List<WatchlistItem> findAll(long memberId) {
        return jdbc.query(FIND_ALL, new MapSqlParameterSource("memberId", memberId), (rs, i) -> new WatchlistItem(
                rs.getString("apt_seq"),
                rs.getString("name"),
                rs.getString("sgg_cd"),
                rs.getString("sgg_nm"),
                rs.getObject("area_group", Integer.class),
                rs.getObject("created_at", OffsetDateTime.class)));
    }

    /** @param areaGroup 목표 면적. null이면 이미 저장된 면적을 바꾸지 않는다 */
    public void add(long memberId, String aptSeq, Integer areaGroup) {
        jdbc.update(ADD, params(memberId, aptSeq).addValue("areaGroup", areaGroup, Types.INTEGER));
    }

    public void remove(long memberId, String aptSeq) {
        jdbc.update(REMOVE, params(memberId, aptSeq));
    }

    public int count(long memberId) {
        return jdbc.queryForObject(COUNT,
                new MapSqlParameterSource("memberId", memberId), Integer.class);
    }

    public boolean exists(long memberId, String aptSeq) {
        return jdbc.queryForObject(EXISTS, params(memberId, aptSeq), Boolean.class);
    }

    private static MapSqlParameterSource params(long memberId, String aptSeq) {
        return new MapSqlParameterSource()
                .addValue("memberId", memberId)
                .addValue("aptSeq", aptSeq);
    }
}
