import type { UseQueryResult } from '@tanstack/react-query'
import { Link } from 'react-router'
import type { Schemas } from '../api/client'
import { NEARBY_LIMIT } from '../api/queries'
import { formatDistance } from '../lib/format'
import { ComplexRow } from './ComplexRow'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { Loading } from './Loading'

export function NearbyList({ query, radius }: { query: UseQueryResult<Schemas['NearbyComplexes']>; radius: number }) {
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => query.refetch()} showSearchLink={false} />
  }
  if (query.data === undefined) {
    return <Loading label="주변 단지 불러오는 중" />
  }
  const { items, totalCount } = query.data
  if (items.length === 0) {
    return (
      <EmptyState title="반경 안에 단지가 없어요">반경을 넓히거나 지도에서 다른 곳을 눌러 보세요.</EmptyState>
    )
  }
  return (
    <section aria-label="주변 단지 목록" className={query.isPlaceholderData ? 'opacity-50 transition-opacity' : undefined}>
      <p className="text-sm text-slate-600">
        반경 {formatDistance(radius)} 안 {totalCount.toLocaleString('ko-KR')}개
        {totalCount > items.length &&
          ` 중 가까운 ${items.length.toLocaleString('ko-KR')}개만 보여요 (최대 ${NEARBY_LIMIT}개)`}
      </p>
      <p className="mt-0.5 mb-2 text-xs text-slate-500">
        최근 12개월 거래 수는 일괄 거래(같은 단지·같은 날 10건 이상)를 뺀 수예요.
      </p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.aptSeq}>
            <NearbyItem item={item} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function NearbyItem({ item }: { item: Schemas['NearbyComplex'] }) {
  return (
    <Link
      to={`/complexes/${encodeURIComponent(item.aptSeq)}`}
      className="flex rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-400"
    >
      <ComplexRow item={item} distanceM={item.distanceM} />
    </Link>
  )
}
