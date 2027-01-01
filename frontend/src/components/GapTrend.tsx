import { useQuery } from '@tanstack/react-query'
import { priceGapQuery } from '../api/queries'
import { DEFAULT_PERIOD } from '../lib/month'
import { fillQuarters, QUARTER_PERIODS, quarterRange, splitQuarters } from '../lib/quarter'
import { homeParam, type SimulatorHome } from '../lib/simulatorParams'
import { usePeriodParam } from '../lib/usePeriodParam'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { GAP_CHART_HEIGHT, GapChart, GapTable, HomePriceChart, HomePriceLegend } from './GapCharts'
import { Loading } from './Loading'
import { PeriodSelector } from './PeriodSelector'

/** 두 집의 분기별 가격 차이(막대)와 가격(선). 단위가 같아도 크기가 달라 한 차트에 겹치지 않고 위아래로 나눈다 */
export function GapTrend({ from, to }: { from: SimulatorHome; to: SimulatorHome }) {
  const [periodParam, setPeriod] = usePeriodParam()
  // 단지 상세에는 있는 5년이 주소에 적혀 있으면 기본으로 본다
  const period = QUARTER_PERIODS.some((option) => option.value === periodParam) ? periodParam : DEFAULT_PERIOD
  const gap = useQuery(priceGapQuery(homeParam(from), homeParam(to)))

  let body
  if (gap.isError) {
    body = <ErrorState error={gap.error} onRetry={() => gap.refetch()} showSearchLink={false} />
  } else if (gap.data === undefined) {
    body = (
      <div style={{ height: GAP_CHART_HEIGHT }} className="flex items-center justify-center">
        <Loading label="가격 차이 불러오는 중" />
      </div>
    )
  } else {
    const { quarters, baseDate, provisionalFrom } = gap.data
    const range = quarterRange(period, baseDate, quarters)
    const rows = splitQuarters(fillQuarters(quarters, range.from, range.to), provisionalFrom)
    body = rows.some((row) => row.item !== null) ? (
      <>
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white px-2 pt-3 pb-2">
          <figure aria-labelledby="gap-caption">
            <figcaption id="gap-caption" className="px-2 pb-2 text-sm">
              <span className="font-medium text-slate-900">가격 차이</span>
              <span className="text-slate-500"> 목표 집 − 지금 집. 0보다 아래면 목표 집이 더 싸요</span>
            </figcaption>
            {rows.some((row) => row.item !== null && row.item.gap !== null) ? (
              <GapChart rows={rows} />
            ) : (
              <p className="px-2 py-8 text-center text-sm text-slate-500">두 집 모두 거래가 있는 분기가 없어요</p>
            )}
          </figure>
          <figure aria-labelledby="home-price-caption">
            <figcaption id="home-price-caption" className="px-2 pb-2 text-sm">
              <span className="font-medium text-slate-900">두 집의 가격</span>
              <span className="text-slate-500"> 분기별 중앙값 (일괄 거래 제외)</span>
            </figcaption>
            <HomePriceChart rows={rows} />
            <HomePriceLegend from={gap.data.from} to={gap.data.to} />
          </figure>
        </div>
        <p className="text-xs text-slate-500">
          흐린 막대와 점선은 집계 중이에요. 신고가 더 들어와 값이 바뀔 수 있어요. 한 집이라도 거래가 없는 분기는 차이를 비워 둬요.
        </p>
        <GapTable rows={rows} />
      </>
    ) : (
      <EmptyState title="이 기간에는 거래가 없어요">기간을 늘려 보세요.</EmptyState>
    )
  }

  return (
    <section aria-labelledby="gap-heading" className="space-y-2">
      <h2 id="gap-heading" className="font-semibold text-slate-900">
        가격 차이 추이
      </h2>
      <PeriodSelector value={period} onChange={setPeriod} options={QUARTER_PERIODS} />
      {body}
    </section>
  )
}
