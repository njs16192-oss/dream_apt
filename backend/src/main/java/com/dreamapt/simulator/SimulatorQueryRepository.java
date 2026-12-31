package com.dreamapt.simulator;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import lombok.RequiredArgsConstructor;

/** 시뮬레이터 조회. 거래는 valid_apt_trade 뷰로 읽고 일괄 거래는 뺀다 (ADR 007 ②③). */
@Repository
@RequiredArgsConstructor
public class SimulatorQueryRepository {

    // TODO(재승): 두 집의 분기별 중앙값·건수 (ADR 013 ①)
    // 입력: :fromAptSeq, :fromArea, :toAptSeq, :toArea, :toExclusive (계약일이 이 날짜보다 이른 거래만)
    // 출력 (분기 오름차순, 두 집 모두 거래가 없는 분기는 행 없음):
    //   quarter      date  분기 첫날
    //   from_median  int   지금 집 중앙값, 거래가 없으면 null. 반올림은 여기서만 한다 (ADR 007 ④)
    //   from_count         지금 집 거래 수, 거래가 없으면 0
    //   to_median    int   목표 집 중앙값, 거래가 없으면 null
    //   to_count           목표 집 거래 수, 거래가 없으면 0
    private static final String QUARTERLY_PRICES = """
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

    private static Integer getInteger(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }

    /** 한 분기의 두 집 중앙값·건수. 차이와 집계 중 여부는 서비스에서 정한다 */
    public record QuarterRow(YearMonth startMonth, Integer fromMedian, int fromCount, Integer toMedian, int toCount) {
    }
}
