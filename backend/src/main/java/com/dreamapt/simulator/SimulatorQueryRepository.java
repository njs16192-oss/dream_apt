package com.dreamapt.simulator;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import lombok.RequiredArgsConstructor;

/** 시뮬레이터 조회. 거래는 valid_apt_trade 뷰로 읽고 일괄 거래는 뺀다 (ADR 007 ②③). */
@Repository
@RequiredArgsConstructor
public class SimulatorQueryRepository {

    // 두 집의 분기별 중앙값·건수 (ADR 013 ①). 한 번 읽어서 FILTER로 두 집을 나눈다.
    // apt_seq IN은 결과에는 필요 없지만, 뷰의 is_bulk 윈도 계산 전에 두 단지로 거르게 한다 (ADR 007 ③)
    // 입력: :fromAptSeq, :fromArea, :toAptSeq, :toArea, :toExclusive (계약일이 이 날짜보다 이른 거래만)
    // 출력 (분기 오름차순, 두 집 모두 거래가 없는 분기는 행 없음):
    //   quarter      date  분기 첫날
    //   from_median  int   지금 집 중앙값, 거래가 없으면 null. 반올림은 여기서만 한다 (ADR 007 ④)
    //   from_count         지금 집 거래 수, 거래가 없으면 0
    //   to_median    int   목표 집 중앙값, 거래가 없으면 null
    //   to_count           목표 집 거래 수, 거래가 없으면 0
    private static final String QUARTERLY_PRICES = """
            SELECT date_trunc('quarter', deal_date::timestamp)::date AS quarter,
                    ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY deal_amount)
                            FILTER (WHERE apt_seq = :fromAptSeq AND area_group = :fromArea))::numeric)::int AS from_median,
                    count(*) FILTER (WHERE apt_seq = :fromAptSeq AND area_group = :fromArea) AS from_count,
                    ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY deal_amount)
                            FILTER (WHERE apt_seq = :toAptSeq AND area_group = :toArea))::numeric)::int AS to_median,
                    count(*) FILTER (WHERE apt_seq = :toAptSeq AND area_group = :toArea) AS to_count
            FROM valid_apt_trade
            WHERE apt_seq IN (:fromAptSeq, :toAptSeq)
            AND ( (apt_seq = :fromAptSeq AND area_group = :fromArea)
                OR (apt_seq = :toAptSeq AND area_group = :toArea) )
            AND NOT is_bulk
            AND deal_date < :toExclusive
            GROUP BY 1
            ORDER BY 1
            """;

    // 여러 집의 최근 6개월·12개월과 1년 전 6개월의 중앙값과 건수 (ADR 013 ②⑧)
    // 입력: :aptSeqs(text 배열), :areaGroups(int 배열). 같은 자리끼리 집 하나다. unnest(배열1, 배열2)로 표처럼 편다
    //       :baseDate(기준일, 이날 계약까지),
    //       :after6·:after12·:after18(기준일의 6·12·18개월 전, 이날보다 늦은 계약부터), :provisionalFrom(집계 중인 첫 달의 1일)
    // 출력 (거래가 없는 집도 한 줄씩, 순서는 상관없다):
    //   apt_seq, area_group            입력한 집 그대로
    //   median6, median12      int     최근 6개월·12개월 중앙값, 거래가 없으면 null. 반올림은 여기서만 한다 (ADR 007 ④)
    //   count6, count12                최근 6개월·12개월 거래 수. 12개월 값에 그보다 오래된 거래가 섞이면 안 된다
    //   provisional_count              계약일이 provisionalFrom 이후(그날 포함)인 거래 수
    //   year_ago_median        int     after18보다 늦고 after12까지(그날 포함)인 거래의 중앙값, 없으면 null
    //   year_ago_count                 같은 기간의 거래 수
    private static final String RECENT_PRICES = """
        SELECT h.apt_seq, h.area_group, p.*
        FROM unnest(:aptSeqs::text[], :areaGroups::int[]) AS h(apt_seq, area_group)
        CROSS JOIN LATERAL (
                SELECT ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY deal_amount)
                        FILTER (WHERE deal_date > :after6))::numeric)::int AS median6,
                count(*) FILTER (WHERE deal_date > :after6) AS count6,
                ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY deal_amount)
                        FILTER (WHERE deal_date > :after12))::numeric)::int AS median12,
                count(*) FILTER (WHERE deal_date > :after12) AS count12,
                count(*) FILTER (WHERE deal_date >= :provisionalFrom) AS provisional_count,
                ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY deal_amount)
                        FILTER (WHERE deal_date <= :after12))::numeric)::int AS year_ago_median,
                count(*) FILTER (WHERE deal_date <= :after12) AS year_ago_count
                FROM valid_apt_trade
                WHERE apt_seq = h.apt_seq
                AND area_group = h.area_group
                AND NOT is_bulk
                AND deal_date > :after18
                AND deal_date <= :baseDate
        ) p
        """;

    private final NamedParameterJdbcTemplate jdbc;

    /** 처음부터 toExclusive 전 계약일까지, 두 집의 분기별 중앙값·건수 */
    public List<QuarterRow> findQuarterlyPrices(HomeRef from, HomeRef to, LocalDate toExclusive) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("fromAptSeq", from.aptSeq())
                .addValue("fromArea", from.areaGroup())
                .addValue("toAptSeq", to.aptSeq())
                .addValue("toArea", to.areaGroup())
                .addValue("toExclusive", toExclusive);
        return jdbc.query(QUARTERLY_PRICES, params, (rs, i) -> new QuarterRow(
                YearMonth.from(rs.getObject("quarter", LocalDate.class)),
                getInteger(rs, "from_median"),
                rs.getInt("from_count"),
                getInteger(rs, "to_median"),
                rs.getInt("to_count")));
    }

    /**
     * 기준일까지 최근 6개월·12개월과 1년 전 6개월의 중앙값과 건수. 거래가 없는 집도 들어 있다.
     *
     * @param provisionalFrom 집계 중인 첫 달의 1일
     */
    public Map<HomeRef, RecentPrices> findRecentPrices(Collection<HomeRef> homes, LocalDate baseDate,
            LocalDate provisionalFrom) {
        List<HomeRef> distinct = homes.stream().distinct().toList();
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("aptSeqs", distinct.stream().map(HomeRef::aptSeq).toArray(String[]::new))
                .addValue("areaGroups", distinct.stream().map(HomeRef::areaGroup).toArray(Integer[]::new))
                .addValue("baseDate", baseDate)
                .addValue("after6", baseDate.minusMonths(6))
                .addValue("after12", baseDate.minusMonths(12))
                .addValue("after18", baseDate.minusMonths(18))
                .addValue("provisionalFrom", provisionalFrom);
        Map<HomeRef, RecentPrices> result = new HashMap<>();
        jdbc.query(RECENT_PRICES, params, rs -> {
            result.put(new HomeRef(rs.getString("apt_seq"), rs.getInt("area_group")), new RecentPrices(
                    getInteger(rs, "median6"),
                    rs.getInt("count6"),
                    getInteger(rs, "median12"),
                    rs.getInt("count12"),
                    rs.getInt("provisional_count"),
                    getInteger(rs, "year_ago_median"),
                    rs.getInt("year_ago_count")));
        });
        return result;
    }

    private static Integer getInteger(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }

    /**
     * 최근 6개월·12개월과 1년 전 6개월의 중앙값(거래가 없으면 null)과 건수. 어느 기간을 쓸지는 PriceEstimate.of가 정한다.
     * 1년 전 6개월은 12개월보다 오래된 거래라 median12·count12에는 들어가지 않는다
     */
    public record RecentPrices(Integer median6, int count6, Integer median12, int count12, int provisionalCount,
            Integer yearAgoMedian, int yearAgoCount) {
    }

    /** 한 분기의 두 집 중앙값·건수. 차이와 집계 중 여부는 서비스에서 정한다 */
    public record QuarterRow(YearMonth startMonth, Integer fromMedian, int fromCount, Integer toMedian, int toCount) {
    }
}
