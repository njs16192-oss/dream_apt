import { describe, expect, it } from 'vitest'
import { estimateLabel, gapChangeLabel, gapLabel } from './target'

const estimate = { amount: 245000, months: 6, count: 9, fewTrades: false, provisional: false }

describe('estimateLabel', () => {
  it.each([
    ['예상가만', {}, '예상가 24억 5,000만'],
    ['12개월로 넓힌 값', { months: 12, count: 2, fewTrades: true }, '예상가 24억 5,000만 · 거래 적음'],
    ['집계 중인 거래가 들어 있음', { provisional: true }, '예상가 24억 5,000만 · 집계 중인 거래 포함'],
    ['둘 다', { fewTrades: true, provisional: true }, '예상가 24억 5,000만 · 거래 적음 · 집계 중인 거래 포함'],
  ])('%s', (_name, overrides, expected) => {
    expect(estimateLabel({ ...estimate, ...overrides })).toBe(expected)
  })

  it('예상가가 없으면 거래가 없다고 알린다', () => {
    expect(estimateLabel(null)).toBe('최근 1년 거래가 없어요')
  })
})

describe('gapLabel', () => {
  it.each([
    [32000, '내 집보다 +3억 2,000만'],
    [-30000, '내 집보다 −3억'],
    [0, '내 집과 예상가가 같아요'],
  ])('%i → %s', (gap, expected) => {
    expect(gapLabel(gap)).toBe(expected)
  })
})

describe('gapChangeLabel', () => {
  it.each([
    // [1년 전 차이, 지금 차이]
    ['양수 → 더 큰 양수', 27000, 32000, '1년 전보다 5,000만 벌어졌어요'],
    ['양수 → 더 작은 양수', 32000, 27000, '1년 전보다 5,000만 좁혀졌어요'],
    ['0 → 양수', 0, 5000, '1년 전보다 5,000만 벌어졌어요'],
    ['양수 → 0', 5000, 0, '1년 전보다 5,000만 좁혀졌어요'],
    ['음수 → 음수 (간격은 좁아졌지만 변화는 양수)', -30000, -10000, '1년 전 차이는 −3억이었어요'],
    ['음수 → 더 작은 음수', -10000, -30000, '1년 전 차이는 −1억이었어요'],
    ['음수 → 양수', -30000, 10000, '1년 전 차이는 −3억이었어요'],
    ['양수 → 음수', 20000, -5000, '1년 전 차이는 +2억이었어요'],
    ['음수 → 0', -5000, 0, '1년 전 차이는 −5,000만이었어요'],
    ['0 → 음수', 0, -5000, '1년 전에는 차이가 없었어요'],
    ['양수 그대로', 20000, 20000, '1년 전과 차이가 같아요'],
    ['음수 그대로', -20000, -20000, '1년 전과 차이가 같아요'],
    ['0 그대로', 0, 0, '1년 전과 차이가 같아요'],
  ])('%s', (_name, yearAgoGap, gap, expected) => {
    expect(gapChangeLabel({ gap, yearAgoGap, gapChange: gap - yearAgoGap })).toBe(expected)
  })

  it('1년 전 값이 없으면 비교할 수 없다고 알린다', () => {
    expect(gapChangeLabel({ gap: 32000, yearAgoGap: null, gapChange: null })).toBe('거래가 적어 1년 전과 비교할 수 없어요')
  })
})
