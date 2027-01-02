import type { UseQueryResult } from '@tanstack/react-query'
import { useId, type ReactNode } from 'react'
import type { Schemas } from '../api/client'
import { formatArea } from '../lib/format'
import type { SimulatorHome } from '../lib/simulatorParams'
import { useComplexSearch } from '../lib/useComplexSearch'
import { ComplexCombobox } from './ComplexCombobox'
import { ErrorState } from './ErrorState'
import { Loading } from './Loading'

type Props = {
  /** "지금 집", "목표 집", "내 집" */
  title: string
  home: SimulatorHome | null
  /** home의 단지 상세. 면적 목록이 여기 있다 */
  detail: UseQueryResult<Schemas['ComplexDetail']>
  onChange: (home: SimulatorHome) => void
  /** 제목 아래 안내 */
  description?: string
  /** 맨 아래에 둘 것 (저장 버튼 등) */
  children?: ReactNode
}

/**
 * 집 하나 고르기: 단지 검색 + 면적 선택. 고른 값은 부모에 있다 (시뮬레이터는 URL, 내 집 카드는 state).
 * 면적이 없거나 단지에 없는 값이면 "면적을 고르세요"로 둔다. 첫 면적을 고른 것처럼 보이지 않게.
 * 검색창은 고른 뒤에도 그대로 두어 언제든 다른 단지로 바꿀 수 있다.
 */
export function HomePicker({ title, home, detail, onChange, description, children }: Props) {
  const headingId = useId()
  const search = useComplexSearch('', null)

  function selectComplex(item: Schemas['ComplexSearchItem']) {
    search.reset()
    // 같은 단지를 다시 고르면 그대로 둔다. 고른 면적과 입력한 가격이 지워지지 않게
    if (item.aptSeq !== home?.aptSeq) onChange({ aptSeq: item.aptSeq, areaGroup: null })
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 id={headingId} className="font-semibold text-slate-900">
        {title}
      </h2>
      {description && <p className="text-sm text-slate-600">{description}</p>}
      <ComplexCombobox
        search={search}
        onSelect={selectComplex}
        label={`${title} 단지명 또는 동`}
        placeholder={home ? '다른 단지로 바꾸기' : '단지명 또는 동 (예: 헬리오시티)'}
      />
      {home && <SelectedHome title={title} home={home} detail={detail} onChange={onChange} />}
      {children}
    </section>
  )
}

type SelectedHomeProps = Pick<Props, 'title' | 'detail' | 'onChange'> & { home: SimulatorHome }

function SelectedHome({ title, home, detail, onChange }: SelectedHomeProps) {
  const areaId = useId()
  if (detail.isError) {
    return (
      <ErrorState
        error={detail.error}
        notFoundTitle="단지를 찾을 수 없어요"
        onRetry={() => detail.refetch()}
        showSearchLink={false}
      />
    )
  }
  if (detail.data === undefined) return <Loading label="단지 불러오는 중" />

  const { name, sggName, umdName, buildYear, areaGroups } = detail.data
  const hasArea = areaGroups.some((group) => group.areaGroup === home.areaGroup)
  const details = [[sggName, umdName].filter(Boolean).join(' '), buildYear !== null && `${buildYear}년 준공`]
  return (
    <div className="space-y-2">
      <div>
        <p className="text-lg font-semibold text-slate-900">{name}</p>
        <p className="text-sm text-slate-500">{details.filter(Boolean).join(' · ')}</p>
      </div>
      {areaGroups.length === 0 ? (
        <p className="text-sm text-slate-600">거래 기록이 없어 비교할 수 없어요. 다른 단지를 골라 주세요.</p>
      ) : (
        <div>
          <label htmlFor={areaId} className="sr-only">
            {title} 면적
          </label>
          <select
            id={areaId}
            value={hasArea ? home.areaGroup! : ''}
            onChange={(event) => onChange({ aptSeq: home.aptSeq, areaGroup: Number(event.target.value) })}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base"
          >
            {!hasArea && (
              <option value="" disabled>
                면적을 고르세요
              </option>
            )}
            {areaGroups.map((group) => (
              <option key={group.areaGroup} value={group.areaGroup}>
                {formatArea(group.areaGroup)} · 거래 {group.tradeCount.toLocaleString('ko-KR')}건
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  )
}
