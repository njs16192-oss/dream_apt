import { Link } from 'react-router'
import type { Schemas } from '../api/client'

type Props = {
  item: Schemas['ComplexSearchItem']
  onShowNearby: (lat: number, lng: number) => void
}

/** 검색 결과 한 줄. 링크 안에 버튼을 넣을 수 없어서 "주변 보기"는 상세 링크 옆에 둔다 */
export function ComplexSearchResult({ item, onShowNearby }: Props) {
  const location = [item.sggName, item.umdName].filter(Boolean).join(' ')
  const { lat, lng } = item
  return (
    <div className="flex items-center rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-400">
      <Link
        to={`/complexes/${encodeURIComponent(item.aptSeq)}`}
        className="flex min-w-0 flex-1 items-center justify-between gap-3 p-4"
      >
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{item.name}</p>
          <p className="mt-0.5 text-sm text-slate-500">
            {location}
            {item.buildYear !== null && ` · ${item.buildYear}년 준공`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs text-slate-500">최근 12개월</p>
          <p className="text-sm font-medium text-slate-800">{item.recentTradeCount.toLocaleString('ko-KR')}건</p>
        </div>
      </Link>
      {/* 좌표가 없는 단지(지오코딩 실패)는 지도에 찍을 수 없어 버튼을 두지 않는다 */}
      {lat !== null && lng !== null && (
        <button
          type="button"
          aria-label={`${item.name} 주변 보기`}
          onClick={() => onShowNearby(lat, lng)}
          className="mr-3 shrink-0 rounded-md border border-slate-200 px-2 py-1.5 text-xs font-medium text-blue-700 hover:bg-slate-100"
        >
          주변 보기
        </button>
      )}
    </div>
  )
}
