import { describe, expect, it } from 'vitest'
import { readAmountInput } from './amountInput'

describe('readAmountInput', () => {
  it.each([0, 1] as const)('비운 칸은 0이 아니라 "입력하지 않음"(null)이다 (min %d)', (min) => {
    expect(readAmountInput('', min)).toEqual({ amount: null })
    expect(readAmountInput('  ', min)).toEqual({ amount: null })
  })

  it('0은 현금·대출이면 값이고 가격이면 오류다', () => {
    expect(readAmountInput('0', 0)).toEqual({ amount: 0 })
    expect(readAmountInput('0', 1)).toEqual({ error: '가격은 0보다 커야 해요.' })
  })

  it('쉼표와 공백은 떼고 읽는다', () => {
    expect(readAmountInput(' 1,230,000 ', 1)).toEqual({ amount: 1_230_000 })
  })

  it('최댓값까지 받는다', () => {
    expect(readAmountInput('10000000', 0)).toEqual({ amount: 10_000_000 })
    expect(readAmountInput('10000001', 0)).toEqual({ error: '1,000억까지 입력할 수 있어요.' })
  })

  it.each(['-1', '1.5', '3억', '1e3'])('숫자가 아니면(%s) 오류', (text) => {
    expect(readAmountInput(text, 0)).toEqual({ error: '만원 단위 숫자만 입력해 주세요.' })
  })
})
