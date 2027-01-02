import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { targetsQuery, WATCHLIST_MAX } from '../api/queries'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { HomeCard } from '../components/HomeCard'
import { Loading } from '../components/Loading'
import { TargetRow } from '../components/TargetRow'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/** 내 집과 관심단지(목표 단지)의 가격 비교. 로그인 확인은 RequireLogin이 한다 (AppRoutes) */
export function WatchlistPage() {
  useDocumentTitle('관심단지')
  const query = useQuery(targetsQuery)

  let body
  if (query.data !== undefined) {
    const { home, targets } = query.data
    body = (
      <>
        {/* 저장 뒤 다시 받기에 실패해도 받아 둔 목록은 남긴다. 오류 화면으로 바꾸면 줄 안의 안내까지 사라진다 */}
        {query.isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <p>최신 내용을 불러오지 못했어요. 아래는 이전에 받은 내용이에요.</p>
            <button
              type="button"
              onClick={() => query.refetch()}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100"
            >
              다시 시도
            </button>
          </div>
        )}
        <HomeCard home={home} />
        {targets.length === 0 ? (
          <EmptyState title="관심단지가 없어요">
            <p>단지 상세 화면에서 ☆ 버튼을 눌러 추가하세요.</p>
            <Link to="/" className="mt-2 inline-block font-medium text-blue-700 underline-offset-2 hover:underline">
              단지 검색으로 가기
            </Link>
          </EmptyState>
        ) : (
          <ul aria-label="관심단지" className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {targets.map((target) => (
              <TargetRow key={target.aptSeq} target={target} home={home} />
            ))}
          </ul>
        )}
      </>
    )
  } else if (query.isError) {
    body = <ErrorState error={query.error} onRetry={() => query.refetch()} />
  } else {
    body = <Loading />
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">관심단지</h1>
        {query.data && (
          <span className="text-sm text-slate-500 tabular-nums">
            {query.data.targets.length} / {WATCHLIST_MAX}
          </span>
        )}
      </div>
      {body}
    </div>
  )
}
