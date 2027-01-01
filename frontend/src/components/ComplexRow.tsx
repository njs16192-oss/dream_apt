import type { Schemas } from '../api/client'
import { formatDistance } from '../lib/format'

type Props = {
  item: Pick<Schemas['ComplexSearchItem'], 'name' | 'sggName' | 'umdName' | 'buildYear' | 'recentTradeCount'>
  /** 중심에서의 거리(m). 주변 단지 목록에만 있다 */
  distanceM?: number
}

/**
 * 단지 한 줄의 내용: 단지명 / 구·동·준공 연도 / 최근 12개월 거래 수.
 * 검색 결과와 주변 단지 목록이 같이 쓴다. 테두리·여백과 눌렀을 때의 동작(링크, 고르기)은 감싸는 쪽이 정한다
 */
export function ComplexRow({ item, distanceM }: Props) {
  const details = [
    distanceM !== undefined && formatDistance(distanceM),
    [item.sggName, item.umdName].filter(Boolean).join(' '),
    item.buildYear !== null && `${item.buildYear}년 준공`,
  ].filter(Boolean)
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate font-semibold text-slate-900">{item.name}</p>
        <p className="mt-0.5 text-sm text-slate-500">{details.join(' · ')}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-xs text-slate-500">최근 12개월</p>
        <p className="text-sm font-medium text-slate-800">{item.recentTradeCount.toLocaleString('ko-KR')}건</p>
      </div>
    </div>
  )
}
