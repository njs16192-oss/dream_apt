import type { Schemas } from '../api/client'
import { formatManwon, formatSignedManwon } from './format'

/** 예상가를 읽을 때 조심할 점. 시뮬레이터와 관심단지가 같은 말을 쓴다 */
export function estimateNotes({ fewTrades, provisional }: Schemas['PriceEstimate']): string[] {
  return [...(fewTrades ? ['거래 적음'] : []), ...(provisional ? ['집계 중인 거래 포함'] : [])]
}

/** "예상가 24억 5,000만 · 거래 적음 · 집계 중인 거래 포함". 최근 12개월 거래가 없으면 안내 */
export function estimateLabel(estimate: Schemas['PriceEstimate'] | null): string {
  if (estimate === null) return '최근 1년 거래가 없어요'
  return [`예상가 ${formatManwon(estimate.amount)}`, ...estimateNotes(estimate)].join(' · ')
}

/** 목표 집 − 내 집. "내 집보다 +3억 2,000만". 다른 집인데 0이면 예상가가 같은 것이다 */
export function gapLabel(gap: number): string {
  return gap === 0 ? '내 집과 예상가가 같아요' : `내 집보다 ${formatSignedManwon(gap)}`
}

/**
 * 1년 전 차이와 비교한 문구 (ADR 013 ⑧).
 * gapChange의 부호는 "목표 집이 내 집에 비해 더 비싸졌나"이지 "벌어졌나"가 아니다.
 * 그래서 두 시점의 차이가 모두 0 이상일 때만 벌어짐·좁혀짐으로 말하고, 하나라도 음수면 1년 전 값을 그대로 보여 준다
 */
export function gapChangeLabel({
  gap,
  yearAgoGap,
  gapChange,
}: {
  gap: number
  yearAgoGap: number | null
  gapChange: number | null
}): string {
  if (yearAgoGap === null || gapChange === null) return '거래가 적어 1년 전과 비교할 수 없어요'
  if (gapChange === 0) return '1년 전과 차이가 같아요'
  if (gap >= 0 && yearAgoGap >= 0) {
    return `1년 전보다 ${formatManwon(Math.abs(gapChange))} ${gapChange > 0 ? '벌어졌어요' : '좁혀졌어요'}`
  }
  if (yearAgoGap === 0) return '1년 전에는 차이가 없었어요'
  return `1년 전 차이는 ${formatSignedManwon(yearAgoGap)}이었어요`
}
