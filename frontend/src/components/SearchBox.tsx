import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { Schemas } from '../api/client'
import { regionsQuery } from '../api/queries'
import type { ComplexSearch } from '../lib/useComplexSearch'
import { ComplexCombobox } from './ComplexCombobox'

type Props = {
  search: ComplexSearch
  onSelect: (item: Schemas['ComplexSearchItem']) => void
  sggCd: string | null
  onRegionChange: (sggCd: string) => void
}

/** 단지명·동 입력창(자동완성)과 구 선택 */
export function SearchBox({ search, onSelect, sggCd, onRegionChange }: Props) {
  const regions = useQuery(regionsQuery)
  // API는 구 코드순으로 준다. 고르기 쉽게 가나다순으로 바꾼다
  const sortedRegions = useMemo(
    () => regions.data?.toSorted((a, b) => a.sggName.localeCompare(b.sggName, 'ko')),
    [regions.data],
  )
  const regionName = regions.data?.find((region) => region.sggCd === sggCd)?.sggName
  return (
    <form role="search" onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-2 sm:flex-row">
      <ComplexCombobox search={search} regionName={regionName} onSelect={onSelect} />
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
