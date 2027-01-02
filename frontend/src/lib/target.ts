import type { Schemas } from '../api/client'
import { formatManwon } from './format'

/** "예상가 24억 5,000만", 12개월로 넓힌 값이면 뒤에 "(거래 적음)". 최근 12개월 거래가 없으면 안내 */
export function estimateLabel(estimate: Schemas['PriceEstimate'] | null): string {
  if (estimate === null) return '최근 1년 거래가 없어요'
  return `예상가 ${formatManwon(estimate.amount)}${estimate.fewTrades ? ' (거래 적음)' : ''}`
}
