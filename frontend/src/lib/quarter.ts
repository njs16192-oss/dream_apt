import type { Schemas } from '../api/client'
import { addMonths, compareMonths, monthOf, PERIODS, type Period, type YearMonth } from './month'

export type GapQuarter = Schemas['GapQuarter']

/** 분기는 첫 달로 적는다 (API의 startMonth와 같다). "2026-07" = 2026년 3분기 */
export type Quarter = YearMonth

/** 그 달이 속한 분기의 첫 달. "2026-09" → "2026-07" */
export function quarterOf(month: YearMonth): Quarter {
  return addMonths(month, -((Number(month.slice(5)) - 1) % 3))
}

/** 집계 중인 분기인가: 분기의 마지막 달 ≥ provisionalFrom. 서버와 같은 규칙이다 (ADR 013 ①) */
export function isProvisionalQuarter(quarter: Quarter, provisionalFrom: YearMonth): boolean {
  return compareMonths(addMonths(quarter, 2), provisionalFrom) >= 0
}

/** "2026-07" → "2026년 3분기" */
export function formatQuarter(quarter: Quarter): string {
  return `${quarter.slice(0, 4)}년 ${quarterNumber(quarter)}분기`
}

/** 좁은 자리용. "2026-07" → "26.3분기" */
export function formatQuarterShort(quarter: Quarter): string {
  return `${quarter.slice(2, 4)}.${quarterNumber(quarter)}분기`
}

function quarterNumber(quarter: Quarter): number {
  return (Number(quarter.slice(5)) + 2) / 3
}

/** x축 눈금. 4분기 이하면 모두, 8분기 이하면 1·3분기, 더 길면 해마다 1분기에 연도만 */
export function quarterTicks(quarters: readonly Quarter[]): { ticks: Quarter[]; format: (quarter: Quarter) => string } {
  if (quarters.length > 8) {
    return { ticks: quarters.filter((quarter) => quarterNumber(quarter) === 1), format: (quarter) => quarter.slice(0, 4) }
  }
  const ticks = quarters.length <= 4 ? [...quarters] : quarters.filter((quarter) => quarterNumber(quarter) % 2 === 1)
  return { ticks, format: formatQuarterShort }
}

/** 분기 차트의 기간 선택지: 1년·3년·전체 (ADR 013). 5년은 전체(2020년부터)와 비슷해서 두지 않는다 */
export const QUARTER_PERIODS = PERIODS.filter((p) => p.value !== '5y')

/**
 * 차트에 그릴 분기 범위. 끝은 기준일이 속한 분기, 1년은 4분기·3년은 12분기다.
 * 전체면 거래가 있는 첫 분기부터. quarters는 API 응답 그대로 오름차순이다.
 */
export function quarterRange(
  period: Period,
  baseDate: string,
  quarters: readonly GapQuarter[],
): { from: Quarter; to: Quarter } {
  const to = quarterOf(monthOf(baseDate))
  const months = PERIODS.find((p) => p.value === period)?.months
  if (months !== undefined) return { from: addMonths(to, -(months - 3)), to }
  return { from: quarters[0]?.startMonth ?? to, to }
}

export type FilledQuarter = {
  quarter: Quarter
  /** 그 분기의 응답. 두 집 모두 거래가 없으면 null */
  item: GapQuarter | null
}

/**
 * from부터 to까지(둘 다 포함) 모든 분기를 만들고, 응답에 없는 분기는 item = null로 채운다.
 * 범위 밖의 분기는 버린다. 월별의 fillMonths(month.ts)와 같은 일을 3개월 간격으로 한다.
 */
export function fillQuarters(quarters: readonly GapQuarter[], from: Quarter, to: Quarter): FilledQuarter[] {
  const byQuarter = new Map(quarters.map((q) => [q.startMonth, q]))   // 분기 → 응답 (Java의 HashMap)
  const result: FilledQuarter[] = []
  for (let quarter = from; compareMonths(quarter, to) <= 0; quarter = addMonths(quarter, 3)) {
    result.push({ quarter, item: byQuarter.get(quarter) ?? null })    // 응답에 없으면 null
  }
  return result
}

/** 차트 한 칸. 집마다 확정(실선)과 집계 중(점선) 두 선의 값이 있다. 그 선에 그릴 값이 없으면 null */
export type QuarterRow = FilledQuarter & {
  fromConfirmed: number | null
  fromProvisional: number | null
  toConfirmed: number | null
  toProvisional: number | null
}

/**
 * 두 집의 가격(fromMedian, toMedian)을 확정 선과 집계 중 선으로 나눈다. 월별의 splitProvisional(series.ts)과 같은 일이다.
 *
 * - 확정 분기의 값은 …Confirmed에, 집계 중인 분기의 값은 …Provisional에 넣는다
 * - 경계 분기(바로 다음 분기부터 집계 중인 마지막 확정 분기)의 값은 둘 다에 넣는다. 그래야 실선과 점선이 이어져 보인다
 * - 한 집만 거래가 있으면 그 집의 값만 있고 다른 집은 null이다
 */
export function splitQuarters(filled: readonly FilledQuarter[], provisionalFrom: YearMonth): QuarterRow[] {
  return filled.map((row) => {
    const provisional = isProvisionalQuarter(row.quarter, provisionalFrom)
    // 경계: 나는 확정인데, 3달 뒤 분기는 집계 중
    const boundary = !provisional && isProvisionalQuarter(addMonths(row.quarter, 3), provisionalFrom)
    const fromValue = row.item?.fromMedian ?? null
    const toValue = row.item?.toMedian ?? null
    return {
      ...row,
      fromConfirmed: provisional ? null : fromValue,
      fromProvisional: provisional || boundary ? fromValue : null,
      toConfirmed: provisional ? null : toValue,
      toProvisional: provisional || boundary ? toValue : null,
    }
  })
}
