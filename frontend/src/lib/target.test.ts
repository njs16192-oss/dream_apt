import { describe, expect, it } from 'vitest'
import { estimateLabel } from './target'

const estimate = { amount: 245000, months: 6, count: 9, fewTrades: false, provisional: false }

describe('estimateLabel', () => {
  it('예상가를 억·만으로 쓴다', () => {
    expect(estimateLabel(estimate)).toBe('예상가 24억 5,000만')
  })

  it('12개월로 넓힌 값이면 거래 적음을 붙인다', () => {
    expect(estimateLabel({ ...estimate, months: 12, count: 2, fewTrades: true })).toBe('예상가 24억 5,000만 (거래 적음)')
  })

  it('예상가가 없으면 거래가 없다고 알린다', () => {
    expect(estimateLabel(null)).toBe('최근 1년 거래가 없어요')
  })
})
