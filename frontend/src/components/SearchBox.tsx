import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { regionsQuery } from '../api/queries'

type Props = {
  input: string
  onInputChange: (value: string) => void
  sggCd: string | null
  onRegionChange: (sggCd: string) => void
}

/** 단지명·동 입력창과 구 선택 */
export function SearchBox({ input, onInputChange, sggCd, onRegionChange }: Props) {
  const regions = useQuery(regionsQuery)
  // API는 구 코드순으로 준다. 고르기 쉽게 가나다순으로 바꾼다
  const sortedRegions = useMemo(
    () => regions.data?.toSorted((a, b) => a.sggName.localeCompare(b.sggName, 'ko')),
    [regions.data],
  )
  return (
    <form role="search" onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-2 sm:flex-row">
      <label htmlFor="search-q" className="sr-only">
        단지명 또는 동
      </label>
      <input
        id="search-q"
        type="search"
        value={input}
        onChange={(event) => onInputChange(event.target.value)}
        maxLength={50}
        placeholder="단지명 또는 동을 입력하세요 (예: 헬리오시티 또는 가락동)"
        autoComplete="off"
        enterKeyHint="search"
        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
      />
      <div className="flex gap-2">
        {/* 서비스 지역이 서울뿐임을 보여 준다. 고를 것이 없어 입력 요소로 만들지 않는다 */}
        <span className="shrink-0 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2.5 text-base text-slate-500">
          서울시
        </span>
        <label htmlFor="search-sgg" className="sr-only">
          구
        </label>
        <select
          id="search-sgg"
          value={sggCd ?? ''}
          onChange={(event) => onRegionChange(event.target.value)}
          disabled={!regions.data}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base disabled:text-slate-400 sm:w-40 sm:flex-none"
        >
          <option value="">{regions.isError ? '구 목록을 못 불러옴' : '전체 구'}</option>
          {sortedRegions?.map((region) => (
            <option key={region.sggCd} value={region.sggCd}>
              {region.sggName}
            </option>
          ))}
        </select>
      </div>
    </form>
  )
}
