import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { complexSearchQuery, regionsQuery, SEARCH_LIMIT } from '../api/queries'
import { ComplexSearchResult } from '../components/ComplexSearchResult'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { Loading } from '../components/Loading'
import { searchTerm } from '../lib/searchTerm'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/** 입력을 멈춘 뒤 URL에 쓰기까지 기다리는 시간 */
const DEBOUNCE_MS = 300

/**
 * 검색 조건은 URL(?q=&sggCd=)이 기준이다. 입력창만 로컬 state로 두고 300ms 뒤 URL에 replace로 쓴다. 지웠을 때는 바로 쓴다.
 * 뒤로 가기처럼 URL이 바깥에서 바뀌면 입력창을 URL 값으로 맞춘다.
 */
export function SearchPage() {
  useDocumentTitle('단지 검색')
  const [params, setParams] = useSearchParams()
  const urlQ = params.get('q') ?? ''
  const sggCd = params.get('sggCd') || null

  const [input, setInput] = useState(urlQ)
  // 마지막으로 이 화면이 URL에 쓴 q. URL의 q가 이것과 다르면 바깥에서 바뀐 것이다.
  // 비교 없이 URL → 입력을 따라가게 하면, 입력 → URL → 입력으로 되돌아오는 동안 사용자가 친 글자를 덮어쓴다.
  const lastWrittenQ = useRef(urlQ)

  useEffect(() => {
    if (urlQ !== lastWrittenQ.current) {
      lastWrittenQ.current = urlQ
      setInput(urlQ)
    }
  }, [urlQ])

  const writeQ = useCallback(
    (next: string) => {
      if (next === lastWrittenQ.current) return
      lastWrittenQ.current = next
      setParams(
        (prev) => {
          const updated = new URLSearchParams(prev)
          if (next) updated.set('q', next)
          else updated.delete('q')
          return updated
        },
        { replace: true },
      )
    },
    [setParams],
  )

  // 입력 → URL. 타이머는 지금 입력값으로만 건다. 기다리는 사이 URL의 q가 바깥에서 바뀌면 위 effect가 입력창을 맞추고,
  // 입력값이 바뀌면서 타이머가 취소되므로 지난 검색어가 다시 쓰이지 않는다.
  // setParams는 URL이 바뀔 때마다 새 함수라 이 effect도 그때 다시 돈다. 그래서 여기서 바로 쓰면 안 된다:
  // 아직 URL을 따라가지 못한 입력값으로 방금 바뀐 URL을 덮어쓴다
  useEffect(() => {
    const timer = setTimeout(() => writeQ(input.trim()), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [input, writeQ])

  function changeInput(value: string) {
    setInput(value)
    // 지웠으면 기다리지 않는다. 이전 결과가 남아 보이지 않게
    if (value.trim() === '') writeQ('')
  }

  function changeRegion(value: string) {
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        if (value) updated.set('sggCd', value)
        else updated.delete('sggCd')
        return updated
      },
      { replace: true },
    )
  }

  const regions = useQuery(regionsQuery)
  const selectedRegion = regions.data?.find((region) => region.sggCd === sggCd)

  const term = searchTerm(urlQ)
  const search = useQuery({ ...complexSearchQuery(term ?? '', sggCd), enabled: term !== null })
  const showGuide = term === null

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">단지 검색</h1>

      <form role="search" onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="search-q" className="sr-only">
          단지명 또는 동
        </label>
        <input
          id="search-q"
          type="search"
          value={input}
          onChange={(event) => changeInput(event.target.value)}
          maxLength={50}
          placeholder="단지명 또는 동 (예: 헬리오시티, 가락동)"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
        />
        <label htmlFor="search-sgg" className="sr-only">
          구
        </label>
        <select
          id="search-sgg"
          value={sggCd ?? ''}
          onChange={(event) => changeRegion(event.target.value)}
          disabled={!regions.data}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base disabled:text-slate-400 sm:w-40"
        >
          <option value="">{regions.isError ? '구 목록을 못 불러옴' : '전체 구'}</option>
          {regions.data?.map((region) => (
            <option key={region.sggCd} value={region.sggCd}>
              {region.sggName}
            </option>
          ))}
        </select>
      </form>

      {selectedRegion && (
        <Link
          to={`/regions/${selectedRegion.sggCd}`}
          className="inline-block text-sm font-medium text-blue-700 underline-offset-2 hover:underline"
        >
          {selectedRegion.sggName} 거래량 보기 →
        </Link>
      )}

      {showGuide ? (
        <EmptyState title="단지 이름이나 동으로 검색하세요">
          단지명은 한 글자, 동 이름은 두 글자부터 검색할 수 있어요. 예: 헬리오시티, 래미안, 가락동
        </EmptyState>
      ) : search.isError ? (
        <ErrorState error={search.error} onRetry={() => search.refetch()} showSearchLink={false} />
      ) : search.data === undefined ? (
        <Loading label="검색 중" />
      ) : search.data.length === 0 ? (
        <EmptyState title={`'${term}' 검색 결과가 없어요`}>
          {selectedRegion ? `${selectedRegion.sggName} 안에서만 찾았어요. 구 필터를 풀어 보세요.` : '단지명 일부나 법정동 이름(예: 가락동)으로 검색해 보세요.'}
        </EmptyState>
      ) : (
        <section aria-label="검색 결과" className={search.isPlaceholderData ? 'opacity-50 transition-opacity' : undefined}>
          <p className="mb-2 text-xs text-slate-500">최근 12개월 거래 수는 일괄 거래(같은 단지·같은 날 10건 이상)를 뺀 수예요.</p>
          <ul className="space-y-2">
            {search.data.map((item) => (
              <li key={item.aptSeq}>
                <ComplexSearchResult item={item} />
              </li>
            ))}
          </ul>
          {search.data.length >= SEARCH_LIMIT && (
            <p className="mt-3 text-center text-sm text-slate-500">
              결과가 더 있을 수 있어요. 검색어를 더 구체적으로 입력해 보세요.
            </p>
          )}
        </section>
      )}
    </div>
  )
}
