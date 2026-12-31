import type { UseQueryResult } from '@tanstack/react-query'
import type { Schemas } from '../api/client'
import { SEARCH_LIMIT } from '../api/queries'
import { ComplexSearchResult } from './ComplexSearchResult'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { Loading } from './Loading'

type Props = {
  query: UseQueryResult<Schemas['ComplexSearchItem'][]>
  term: string
  /** 구 필터 중이면 그 구 이름 */
  regionName?: string
  onShowNearby: (lat: number, lng: number) => void
}

export function SearchResultList({ query, term, regionName, onShowNearby }: Props) {
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => query.refetch()} showSearchLink={false} />
  }
  if (query.data === undefined) {
    return <Loading label="검색 중" />
  }
  if (query.data.length === 0) {
    return (
      <EmptyState title={`'${term}' 검색 결과가 없어요`}>
        {regionName
          ? `${regionName} 안에서만 찾았어요. 구 필터를 풀어 보세요.`
          : '단지명 일부나 법정동 이름(예: 가락동)으로 검색해 보세요.'}
      </EmptyState>
    )
  }
  return (
    <section aria-label="검색 결과" className={query.isPlaceholderData ? 'opacity-50 transition-opacity' : undefined}>
      <p className="mb-2 text-xs text-slate-500">최근 12개월 거래 수는 일괄 거래(같은 단지·같은 날 10건 이상)를 뺀 수예요.</p>
      <ul className="space-y-2">
        {query.data.map((item) => (
          <li key={item.aptSeq}>
            <ComplexSearchResult item={item} onShowNearby={onShowNearby} />
          </li>
        ))}
      </ul>
      {query.data.length >= SEARCH_LIMIT && (
        <p className="mt-3 text-center text-sm text-slate-500">
          결과가 더 있을 수 있어요. 검색어를 더 구체적으로 입력해 보세요.
        </p>
      )}
    </section>
  )
}
