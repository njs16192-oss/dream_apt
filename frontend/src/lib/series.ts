import { addMonths, compareMonths, fillMonths, type FilledMonth, type YearMonth } from './month'

export type SplitRow<T> = {
  month: YearMonth
  item: T | null
  /** 확정 구간 선의 값. 집계 중 달이면 null */
  confirmed: number | null
  /** 집계 중 구간 선의 값. 경계 달(마지막 확정 달)도 넣어서 두 선이 이어 보이게 한다 */
  provisional: number | null
}

/**
 * 선 하나의 일부만 점선으로 그릴 수 없어서 확정(실선)·집계 중(점선) 두 선으로 나눈다 (ADR 008 ③).
 * 경계 달이 빈 달(null)이면 공유할 점이 없어 두 선이 떨어진다. 빈 달에서 선을 끊는 규칙과 같은 결과다.
 */
export function splitProvisional<T>(
  filled: readonly FilledMonth<T>[],
  provisionalFrom: YearMonth,
  value: (item: T) => number,
): SplitRow<T>[] {
  const boundary = addMonths(provisionalFrom, -1)
  return filled.map(({ month, item }) => {
    const v = item === null ? null : value(item)
    const isProvisional = compareMonths(month, provisionalFrom) >= 0
    return {
      month,
      item,
      confirmed: isProvisional ? null : v,
      provisional: isProvisional || month === boundary ? v : null,
    }
  })
}

/**
 * 앞뒤 달이 모두 비어 있는(범위 끝이면 한쪽만) 값 있는 달. connectNulls={false}에서는 이런 달에 선이 그려지지 않아
 * 점으로 따로 표시해야 한다. 집계 중 달이면 점도 흐리게 그리도록 provisional을 담는다.
 */
export function isolatedMonths(
  rows: readonly { month: YearMonth; item: unknown }[],
  provisionalFrom: YearMonth,
): Map<YearMonth, { provisional: boolean }> {
  const result = new Map<YearMonth, { provisional: boolean }>()
  rows.forEach((row, index) => {
    if (row.item === null) return
    const prev = rows[index - 1]
    const next = rows[index + 1]
    if ((prev === undefined || prev.item === null) && (next === undefined || next.item === null)) {
      result.set(row.month, { provisional: compareMonths(row.month, provisionalFrom) >= 0 })
    }
  })
  return result
}

const eok = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })
const man = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 })

/** 가격 y축 눈금 (만원). 245000 → "24.5억", 90000 → "9억", 9000 → "9,000만", -15000 → "-1.5억", 0 → "0" */
export function formatEokAxis(manwon: number): string {
  if (manwon === 0) return '0'
  return Math.abs(manwon) >= 10000 ? `${eok.format(manwon / 10000)}억` : `${man.format(manwon)}만`
}

/**
 * x축 눈금 달과 표기. 기간 길이에 따라 간격을 바꾼다: 연도 눈금만 쓰면 1년 보기에 눈금이 1–2개뿐이다.
 * - 6개월 이하: 매달 "26.04"
 * - 24개월 이하: 분기 첫 달(1·4·7·10월) "26.04"
 * - 그보다 길면: 매년 1월 "2024"
 */
export function monthTicks(from: YearMonth, to: YearMonth): { ticks: YearMonth[]; format: (month: YearMonth) => string } {
  const span = compareMonths(to, from) + 1
  const yearly = span > 24
  const step = span <= 6 ? 1 : 3
  const ticks: YearMonth[] = []
  for (let month = from; compareMonths(month, to) <= 0; month = addMonths(month, 1)) {
    const monthNumber = Number(month.slice(5))
    if (yearly ? monthNumber === 1 : (monthNumber - 1) % step === 0) ticks.push(month)
  }
  return {
    ticks,
    format: yearly ? (month) => month.slice(0, 4) : (month) => `${month.slice(2, 4)}.${month.slice(5)}`,
  }
}

const seoulMonthFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' })

/** 서울 기준 이번 달 "2026-10". 사용자 PC 시계를 따른다 */
export function seoulMonth(now: Date = new Date()): YearMonth {
  return seoulMonthFormat.format(now)
}

/**
 * y축 눈금. 데이터 범위를 덮는 깔끔한 간격(1·2·2.5·5 × 10ⁿ)으로 나눈다.
 * 간격은 정수만 쓴다 (만원, 건). 그래서 2.5 × 10⁰은 건너뛰고 1보다 잘게 나누지 않는다.
 * Recharts 기본 눈금은 "30.55억, 29.9억", "450, 1,350"처럼 끝자리가 지저분할 수 있다.
 * 가격은 값만 넘겨 0에서 시작하지 않게, 거래량은 0을 같이 넘겨 0부터 시작하게 쓴다.
 * 값이 하나뿐이면 위아래 5%를 띄우되, 0 아래로는 내려가지 않는다.
 */
export function niceTicks(values: readonly number[], count = 5): number[] {
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) {
    const pad = Math.max(Math.round(max * 0.05), 1)
    min = min >= 0 ? Math.max(min - pad, 0) : min - pad
    max += pad
  }
  const rough = (max - min) / (count - 1)
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step =
    [1, 2, 2.5, 5, 10]
      .map((m) => m * magnitude)
      .filter(Number.isInteger)
      .find((s) => s >= rough) ?? 1
  const ticks: number[] = []
  for (let tick = Math.floor(min / step) * step; tick < max + step; tick += step) {
    ticks.push(tick)
    if (tick >= max) break
  }
  return ticks
}

export type VolumeRow = { month: YearMonth; count: number; bulkCount: number; provisional: boolean }

/**
 * 거래량은 빈 달(응답에 없음)을 0건으로 채운다. 거래가 없던 달의 거래량은 실제로 0이다.
 * 가격과 다르다: 거래 없는 달의 가격은 0이 아니라 모름(null)이라 선을 끊는다.
 */
export function fillVolumeMonths(
  items: readonly VolumeRow[],
  from: YearMonth,
  to: YearMonth,
  provisionalFrom: YearMonth,
): VolumeRow[] {
  return fillMonths(items, from, to).map(
    ({ month, item }) =>
      item ?? { month, count: 0, bulkCount: 0, provisional: compareMonths(month, provisionalFrom) >= 0 },
  )
}
