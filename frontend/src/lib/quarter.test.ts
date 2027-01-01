import { describe, expect, it } from 'vitest'
import { addMonths } from './month'
import {
  fillQuarters,
  formatQuarter,
  formatQuarterShort,
  isProvisionalQuarter,
  quarterOf,
  quarterRange,
  quarterTicks,
  splitQuarters,
  type GapQuarter,
  type QuarterRow,
} from './quarter'

/** 값이 null이면 그 집의 거래가 없는 분기 */
function item(startMonth: string, fromMedian: number | null, toMedian: number | null): GapQuarter {
  return {
    startMonth,
    fromMedian,
    fromCount: fromMedian === null ? 0 : 3,
    toMedian,
    toCount: toMedian === null ? 0 : 3,
    gap: fromMedian === null || toMedian === null ? null : toMedian - fromMedian,
    provisional: false,
  }
}

describe('quarterOf', () => {
  it.each([
    ['2026-01', '2026-01'],
    ['2026-03', '2026-01'],
    ['2026-04', '2026-04'],
    ['2026-09', '2026-07'],
    ['2026-12', '2026-10'],
  ])('%s → %s', (month, expected) => {
    expect(quarterOf(month)).toBe(expected)
  })
})

describe('isProvisionalQuarter', () => {
  it.each([
    // 기준일 2026-10-25: 9월부터 집계 중이라 3분기도 집계 중이다
    ['2026-04', '2026-09', false],
    ['2026-07', '2026-09', true],
    ['2026-10', '2026-09', true],
    // 기준일 2026-11-10: 10월부터라 3분기는 확정이다
    ['2026-07', '2026-10', false],
    ['2026-10', '2026-10', true],
  ])('%s 분기, %s부터 집계 중 → %s', (quarter, provisionalFrom, expected) => {
    expect(isProvisionalQuarter(quarter, provisionalFrom)).toBe(expected)
  })
})

describe('formatQuarter', () => {
  it.each([
    ['2026-01', '2026년 1분기', '26.1분기'],
    ['2026-10', '2026년 4분기', '26.4분기'],
  ])('%s → %s, %s', (quarter, long, short) => {
    expect(formatQuarter(quarter)).toBe(long)
    expect(formatQuarterShort(quarter)).toBe(short)
  })
})

describe('quarterTicks', () => {
  const quarters = (count: number) => fillQuarters([], '2024-04', addMonths('2024-04', (count - 1) * 3)).map((q) => q.quarter)

  it('4분기까지는 모두 적는다', () => {
    const { ticks, format } = quarterTicks(quarters(4))
    expect(ticks.map(format)).toEqual(['24.2분기', '24.3분기', '24.4분기', '25.1분기'])
  })

  it('8분기까지는 1분기와 3분기만 적는다', () => {
    const { ticks, format } = quarterTicks(quarters(8))
    expect(ticks.map(format)).toEqual(['24.3분기', '25.1분기', '25.3분기', '26.1분기'])
  })

  it('더 길면 해마다 1분기에 연도만 적는다', () => {
    const { ticks, format } = quarterTicks(quarters(9))
    expect(ticks).toEqual(['2025-01', '2026-01'])
    expect(ticks.map(format)).toEqual(['2025', '2026'])
  })
})

describe('quarterRange', () => {
  const quarters = [item('2020-04', 1, 2), item('2026-07', 1, 2)]

  it.each([
    ['1y', '2026-01'],
    ['3y', '2024-01'],
    ['all', '2020-04'],
  ] as const)('%s면 %s부터 기준일의 분기까지', (period, from) => {
    expect(quarterRange(period, '2026-11-10', quarters)).toEqual({ from, to: '2026-10' })
  })

  it('거래가 없으면 전체는 기준일의 분기 하나', () => {
    expect(quarterRange('all', '2026-11-10', [])).toEqual({ from: '2026-10', to: '2026-10' })
  })
})

describe('fillQuarters', () => {
  it('해를 넘겨 3개월 간격으로 만들고 없는 분기는 null로 채운다', () => {
    const q3 = item('2025-07', 100, 200)
    const q2 = item('2026-04', 110, null)

    expect(fillQuarters([q3, q2], '2025-07', '2026-07')).toEqual([
      { quarter: '2025-07', item: q3 },
      { quarter: '2025-10', item: null },
      { quarter: '2026-01', item: null },
      { quarter: '2026-04', item: q2 },
      { quarter: '2026-07', item: null },
    ])
  })

  it('범위 밖의 분기는 버린다', () => {
    const inside = item('2026-04', 110, 210)

    expect(fillQuarters([item('2026-01', 1, 2), inside, item('2026-07', 1, 2)], '2026-04', '2026-04')).toEqual([
      { quarter: '2026-04', item: inside },
    ])
  })

  it('응답이 비어 있어도 범위만큼 만든다', () => {
    expect(fillQuarters([], '2026-04', '2026-07')).toEqual([
      { quarter: '2026-04', item: null },
      { quarter: '2026-07', item: null },
    ])
  })
})

describe('splitQuarters', () => {
  /** 분기마다 [지금 집 확정, 지금 집 집계 중, 목표 집 확정, 목표 집 집계 중] */
  const values = (rows: QuarterRow[]) =>
    rows.map((row) => [row.fromConfirmed, row.fromProvisional, row.toConfirmed, row.toProvisional])
  const split = (items: [string, number | null, number | null][], provisionalFrom: string) =>
    splitQuarters(
      items.map(([quarter, from, to]) => ({
        quarter,
        item: from === null && to === null ? null : item(quarter, from, to),
      })),
      provisionalFrom,
    )

  it('확정은 실선, 집계 중은 점선에 넣고 경계 분기(2분기)는 둘 다에 넣는다', () => {
    const rows = split(
      [
        ['2026-01', 100, 200],
        ['2026-04', 110, 210],
        ['2026-07', 120, 220],
        ['2026-10', 130, 230],
      ],
      '2026-09',
    )

    expect(values(rows)).toEqual([
      [100, null, 200, null],
      [110, 110, 210, 210],
      [null, 120, null, 220],
      [null, 130, null, 230],
    ])
  })

  it('provisionalFrom이 분기의 첫 달이면 그 앞 분기(3분기)가 경계다', () => {
    const rows = split(
      [
        ['2026-04', 110, 210],
        ['2026-07', 120, 220],
        ['2026-10', 130, 230],
      ],
      '2026-10',
    )

    expect(values(rows)).toEqual([
      [110, null, 210, null],
      [120, 120, 220, 220],
      [null, 130, null, 230],
    ])
  })

  it('한 집만 거래가 있으면 그 집의 값만 넣는다', () => {
    const rows = split(
      [
        ['2026-01', 100, null],
        ['2026-04', null, 210],
        ['2026-07', 120, null],
      ],
      '2026-09',
    )

    expect(values(rows)).toEqual([
      [100, null, null, null],
      [null, null, 210, 210],
      [null, 120, null, null],
    ])
  })

  it('빈 분기는 값이 모두 null이고, 분기와 응답을 그대로 담는다', () => {
    const q1 = item('2026-01', 100, 200)

    expect(splitQuarters([{ quarter: '2026-01', item: q1 }, { quarter: '2026-04', item: null }], '2026-09')).toEqual([
      { quarter: '2026-01', item: q1, fromConfirmed: 100, fromProvisional: null, toConfirmed: 200, toProvisional: null },
      { quarter: '2026-04', item: null, fromConfirmed: null, fromProvisional: null, toConfirmed: null, toProvisional: null },
    ])
  })
})
