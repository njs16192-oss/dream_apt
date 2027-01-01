import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Rectangle,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Schemas } from '../api/client'
import { CHART } from '../lib/chartTheme'
import { formatManwon, formatSignedManwon } from '../lib/format'
import { formatQuarter, formatQuarterShort, quarterTicks, type Quarter, type QuarterRow } from '../lib/quarter'
import { formatEokAxis, niceTicks } from '../lib/series'

type Props = { rows: readonly QuarterRow[] }

export const GAP_CHART_HEIGHT = 200
const PRICE_CHART_HEIGHT = 220

// 위아래 두 차트의 분기 위치가 맞도록 여백과 y축 폭을 같게 쓴다
const MARGIN = { top: 8, right: 12, bottom: 0, left: 0 }
const Y_AXIS = {
  width: 56,
  tickFormatter: formatEokAxis,
  tickLine: false,
  axisLine: false,
  tick: { fill: CHART.axisText, fontSize: 12 },
} as const

function xAxis(rows: readonly QuarterRow[]) {
  const { ticks, format } = quarterTicks(rows.map((row) => row.quarter))
  return {
    dataKey: 'quarter',
    // 선 차트의 기본은 첫 점을 y축에 붙인다. 막대와 같은 자리에 오게 칸의 가운데에 둔다
    scale: 'band',
    ticks,
    tickFormatter: format,
    interval: 0,
    tickLine: false,
    tick: { fill: CHART.axisText, fontSize: 12 },
  } as const
}

/** 분기별 가격 차이 막대. 0에서 위(목표 집이 비쌈)나 아래(더 쌈)로 뻗는다. 차이를 모르는 분기는 빈 자리로 남는다 */
export function GapChart({ rows }: Props) {
  const yTicks = niceTicks([0, ...rows.flatMap((row) => row.item?.gap ?? [])])
  return (
    <div style={{ height: GAP_CHART_HEIGHT }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows as QuarterRow[]} margin={MARGIN} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis {...xAxis(rows)} axisLine={false} />
          <YAxis {...Y_AXIS} domain={[yTicks[0], yTicks[yTicks.length - 1]]} ticks={yTicks} />
          <Tooltip cursor={{ fill: 'rgba(15, 23, 42, 0.05)' }} content={tooltipContent(rows)} />
          <Bar dataKey="item.gap" maxBarSize={24} shape={GapBar} isAnimationActive={false} />
          <ReferenceLine y={0} stroke={CHART.axis} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** 음수면 height가 음수로 와서, 위쪽 모서리를 둥글게 하면 늘 0에서 먼 끝이 둥글어진다 */
function GapBar(props: { x?: number; y?: number; width?: number; height?: number; payload?: QuarterRow }) {
  const style = { fill: CHART.gap, fillOpacity: props.payload?.item?.provisional ? CHART.provisionalOpacity : 1 }
  // 차이가 0이면 막대 높이도 0이라 거래가 없는 분기처럼 비어 보인다. 0 위에 얇은 선을 그려 구분한다
  if (props.payload?.item?.gap === 0) return <rect x={props.x} y={(props.y ?? 0) - 3} width={props.width} height={3} {...style} />
  return <Rectangle {...props} {...style} radius={[4, 4, 0, 0]} />
}

type Side = 'from' | 'to'
const medianOf = (row: QuarterRow | undefined, side: Side) => row?.item?.[`${side}Median`] ?? null

/** 두 집의 분기별 중앙값 선. 빈 분기에서는 선을 끊는다 */
export function HomePriceChart({ rows }: Props) {
  const yTicks = niceTicks(rows.flatMap((row) => [medianOf(row, 'from') ?? [], medianOf(row, 'to') ?? []].flat()))
  return (
    <div style={{ height: PRICE_CHART_HEIGHT }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows as QuarterRow[]} margin={MARGIN}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis {...xAxis(rows)} axisLine={{ stroke: CHART.axis }} />
          {/* 0에서 시작하지 않는다. 선은 길이가 아니라 위치와 기울기로 읽는다 */}
          <YAxis {...Y_AXIS} domain={[yTicks[0], yTicks[yTicks.length - 1]]} ticks={yTicks} />
          <Tooltip cursor={{ stroke: CHART.axis }} content={tooltipContent(rows)} />
          {(['from', 'to'] as const).flatMap((side) => [
            <Line
              key={`${side}Confirmed`}
              dataKey={`${side}Confirmed`}
              {...lineStyle(side)}
              dot={isolatedDot(rows, side, false)}
              activeDot={{ r: 4, stroke: CHART.surface, strokeWidth: 2 }}
            />,
            <Line
              key={`${side}Provisional`}
              dataKey={`${side}Provisional`}
              {...lineStyle(side)}
              strokeOpacity={CHART.provisionalOpacity}
              strokeDasharray="4 4"
              dot={isolatedDot(rows, side, true)}
              activeDot={false}
            />,
          ])}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

const lineStyle = (side: Side) =>
  ({
    stroke: CHART[side],
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    connectNulls: false,
    isAnimationActive: false,
  }) as const

/** 앞뒤 분기가 모두 비면 선이 그려지지 않으므로 점으로 표시한다. 집계 중인 분기는 점선 쪽에서 흐리게 (경계 분기는 확정) */
function isolatedDot(rows: readonly QuarterRow[], side: Side, provisional: boolean) {
  return function IsolatedDot(props: { cx?: number; cy?: number; index?: number }) {
    const { cx, cy, index = -1 } = props
    const row = rows[index] as QuarterRow | undefined
    const isolated =
      medianOf(row, side) !== null && medianOf(rows[index - 1], side) === null && medianOf(rows[index + 1], side) === null
    if (!isolated || row?.item?.provisional !== provisional || cx == null || cy == null) return <g key={index} />
    return (
      <circle
        key={index}
        cx={cx}
        cy={cy}
        r={4}
        fill={CHART[side]}
        fillOpacity={provisional ? CHART.provisionalOpacity : 1}
        stroke={CHART.surface}
        strokeWidth={2}
      />
    )
  }
}

/** 두 차트가 같은 말풍선을 쓴다. 어느 쪽에 올려도 그 분기의 차이와 두 집의 가격을 함께 본다 */
function tooltipContent(rows: readonly QuarterRow[]) {
  return function QuarterTooltip({ active, label }: { active?: boolean; label?: unknown }) {
    const row = active ? rows.find(({ quarter }) => quarter === (label as Quarter)) : undefined
    if (!row) return null
    const { item } = row
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm">
        <p className="text-slate-500">
          {formatQuarter(row.quarter)}
          {item?.provisional && ' · 집계 중'}
        </p>
        {item ? (
          <>
            <p className="mt-0.5 text-sm font-semibold text-slate-900">
              {item.gap === null ? '차이를 알 수 없어요' : `차이 ${formatSignedManwon(item.gap)}`}
            </p>
            <TooltipPrice side="from" label="지금 집" median={item.fromMedian} count={item.fromCount} />
            <TooltipPrice side="to" label="목표 집" median={item.toMedian} count={item.toCount} />
          </>
        ) : (
          <p className="mt-0.5 text-slate-700">거래 없음</p>
        )}
      </div>
    )
  }
}

function TooltipPrice({ side, label, median, count }: { side: Side; label: string; median: number | null; count: number }) {
  return (
    <p className="mt-0.5 flex items-center gap-1.5 text-slate-600">
      <LineKey side={side} />
      {label} {median === null ? '거래 없음' : `${formatManwon(median)} · ${count}건`}
    </p>
  )
}

function LineKey({ side }: { side: Side }) {
  return <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ backgroundColor: CHART[side] }} />
}

export function HomePriceLegend({ from, to }: { from: Schemas['GapHome']; to: Schemas['GapHome'] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 px-2 pt-2 text-xs text-slate-600">
      <li className="flex items-center gap-1.5">
        <LineKey side="from" />
        지금 집: {from.name} {from.areaGroup}㎡
      </li>
      <li className="flex items-center gap-1.5">
        <LineKey side="to" />
        목표 집: {to.name} {to.areaGroup}㎡
      </li>
    </ul>
  )
}

/** 표 보기: 거래가 있는 분기만 최신순. 차트를 못 보는 경우(스크린 리더 등)의 대체이기도 하다 */
export function GapTable({ rows }: Props) {
  const items = rows.flatMap((row) => row.item ?? []).reverse()
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-slate-600 select-none">표로 보기</summary>
      <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {/* 360px에서 네 열이 스크롤 없이 들어오는 글자 크기 */}
        <table className="w-full text-xs whitespace-nowrap sm:text-sm">
          <caption className="sr-only">분기별 가격 차이</caption>
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-1.5 py-2 font-medium sm:px-3">분기</th>
              <th className="px-1.5 py-2 text-right font-medium sm:px-3">지금 집</th>
              <th className="px-1.5 py-2 text-right font-medium sm:px-3">목표 집</th>
              <th className="px-1.5 py-2 text-right font-medium sm:px-3">차이</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 align-top tabular-nums">
            {items.map((item) => (
              <tr key={item.startMonth}>
                <td className="px-1.5 py-2 text-slate-600 sm:px-3">
                  {formatQuarterShort(item.startMonth)}
                  {item.provisional && <span className="block text-xs text-slate-500">집계 중</span>}
                </td>
                <PriceCell median={item.fromMedian} count={item.fromCount} />
                <PriceCell median={item.toMedian} count={item.toCount} />
                <td className="px-1.5 py-2 text-right font-medium text-slate-900 sm:px-3">
                  {item.gap === null ? '–' : formatSignedManwon(item.gap)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

function PriceCell({ median, count }: { median: number | null; count: number }) {
  return (
    <td className="px-1.5 py-2 text-right text-slate-700 sm:px-3">
      {median === null ? (
        <span className="text-slate-500">거래 없음</span>
      ) : (
        <>
          {formatManwon(median)}
          <span className="block text-xs text-slate-500">{count}건</span>
        </>
      )}
    </td>
  )
}
