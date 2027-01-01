import { MAX_AMOUNT, parseAmount } from './simulatorParams'

/**
 * 금액 칸에 적힌 글자를 읽은 결과.
 * - amount가 null: 칸을 비웠다 = "입력하지 않음". 주소에서 뺀다. 가격이면 예상가로, 현금·대출이면 0으로 계산한다
 * - amount가 0: 0을 적었다. 현금·대출에서는 올바른 값이라 주소에 남는다 (cash=0)
 * - error: 쓸 수 없는 값. 안내만 하고 주소와 계산은 그대로 둔다
 */
export type AmountInput = { amount: number | null; error?: undefined } | { error: string }

/** min은 가격이면 1, 현금·대출이면 0. 붙여 넣은 "20,000"처럼 쉼표와 공백이 섞인 것은 받아 준다 */
export function readAmountInput(text: string, min: 0 | 1): AmountInput {
  const digits = text.replace(/[,\s]/g, '')
  if (digits === '') return { amount: null }
  const amount = parseAmount(digits, min)
  if (amount !== null) return { amount }
  if (!/^\d+$/.test(digits)) return { error: '만원 단위 숫자만 입력해 주세요.' }
  return { error: Number(digits) > MAX_AMOUNT ? '1,000억까지 입력할 수 있어요.' : '가격은 0보다 커야 해요.' }
}
