import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { ApiError, isNotFound, type Schemas } from '../api/client'
import { complexDetailQuery } from '../api/queries'
import { useAddToWatchlist } from '../api/watchlist'
import { formatArea } from '../lib/format'
import { homeParam } from '../lib/simulatorParams'
import { estimateLabel, gapChangeLabel, gapLabel } from '../lib/target'
import { watchErrorMessage } from '../lib/watchlist'
import { AreaSelect } from './AreaSelect'
import { Loading } from './Loading'

const SMALL_BUTTON =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'

type Props = { target: Schemas['TargetItem']; home: Schemas['TargetHome'] | null }

/** 목표 단지 한 줄: 내 집과의 가격 비교, 목표 면적 고르기, 시뮬레이터로 가기 */
export function TargetRow({ target, home }: Props) {
  const [editing, setEditing] = useState(false)
  const { aptSeq, name, sggName, areaGroup } = target
  const sameHome = home !== null && home.aptSeq === aptSeq && home.areaGroup === areaGroup

  return (
    <li className="space-y-2 px-4 py-3 break-keep wrap-break-word">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          {/* 최대 50줄이라 면적을 이름 줄에 붙여 줄 높이를 줄인다. 이름이 길면 통째로 다음 줄로 내려간다 */}
          <div className="flex flex-wrap items-baseline gap-x-2">
            <Link
              to={`/complexes/${aptSeq}${areaGroup === null ? '' : `?area=${areaGroup}`}`}
              className="font-medium text-slate-900 underline-offset-2 hover:underline"
            >
              {name}
            </Link>
            <span className="text-sm text-slate-500">
              {sggName}
              {areaGroup !== null && ` · ${formatArea(areaGroup)}`}
            </span>
          </div>
          <Comparison target={target} home={home} sameHome={sameHome} />
        </div>
        {!editing && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              aria-label={`${name} ${areaGroup === null ? '면적 고르기' : '면적 바꾸기'}`}
              onClick={() => setEditing(true)}
              className={SMALL_BUTTON}
            >
              {areaGroup === null ? '면적 고르기' : '면적 바꾸기'}
            </button>
            {/* 예상가가 없어도 시뮬레이터에서 가격을 직접 입력할 수 있다 */}
            {home !== null && areaGroup !== null && !sameHome && (
              <Link
                to={`/simulator?from=${homeParam(home)}&to=${homeParam({ aptSeq, areaGroup })}`}
                aria-label={`${name} 시뮬레이터로 보기`}
                className={SMALL_BUTTON}
              >
                시뮬레이터로 보기
              </Link>
            )}
          </div>
        )}
      </div>
      {editing && <AreaEditor target={target} onClose={() => setEditing(false)} />}
    </li>
  )
}

function Comparison({ target, home, sameHome }: Props & { sameHome: boolean }) {
  const { areaGroup, estimate, gap, yearAgoGap, gapChange } = target
  if (areaGroup === null) return <p className="text-sm text-slate-600">목표 면적을 고르면 가격을 보여 드려요</p>
  return (
    <div className="space-y-0.5 tabular-nums">
      {sameHome ? (
        <p className="font-medium text-slate-900">내 집과 같은 집이에요</p>
      ) : (
        gap !== null && (
          <>
            <p className="font-medium text-slate-900">{gapLabel(gap)}</p>
            <p className="text-sm text-slate-600">{gapChangeLabel({ gap, yearAgoGap, gapChange })}</p>
          </>
        )
      )}
      <p className="text-sm text-slate-600">{estimateLabel(estimate)}</p>
      {!sameHome && home !== null && home.estimate === null && estimate !== null && (
        <p className="text-sm text-slate-600">내 집의 예상가가 없어 비교할 수 없어요</p>
      )}
    </div>
  )
}

/**
 * 목표 면적 고르기. 열었을 때만 그 단지의 면적 목록을 받는다 (미리 받으면 최대 50번 요청).
 * 면적은 대신 고르지 않는다. 실패는 모두 이 줄 안에서 알린다
 */
function AreaEditor({ target, onClose }: { target: Schemas['TargetItem']; onClose: () => void }) {
  const detail = useQuery(complexDetailQuery(target.aptSeq))
  const [draft, setDraft] = useState(target.areaGroup)
  const areaGroup = detail.data?.areaGroups.find((group) => group.areaGroup === draft)?.areaGroup ?? null
  const save = useAddToWatchlist(target.aptSeq, areaGroup)

  let body
  if (detail.isError) {
    // 4xx는 다시 시도해도 같다 (ErrorState와 같은 기준)
    const canRetry = !(detail.error instanceof ApiError && detail.error.status < 500)
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-600">
        <p>면적 목록을 불러오지 못했어요.</p>
        {canRetry && (
          <button type="button" onClick={() => detail.refetch()} className={SMALL_BUTTON}>
            다시 시도
          </button>
        )}
      </div>
    )
  } else if (detail.data === undefined) {
    body = <Loading label="면적 불러오는 중" />
  } else if (detail.data.areaGroups.length === 0) {
    body = <p className="text-sm text-slate-600">거래 기록이 없어 고를 수 있는 면적이 없어요.</p>
  } else {
    body = (
      <AreaSelect
        label={`${target.name} 목표 면적`}
        areaGroups={detail.data.areaGroups}
        value={draft}
        onChange={(next) => {
          save.reset()
          setDraft(next)
        }}
        disabled={save.isPending}
      />
    )
  }

  return (
    <div className="space-y-2">
      {body}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => save.mutate(undefined, { onSuccess: onClose })}
          disabled={areaGroup === null || save.isPending}
          className="rounded-lg bg-blue-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {save.isPending ? '저장 중…' : '저장'}
        </button>
        <button type="button" onClick={onClose} disabled={save.isPending} className={SMALL_BUTTON}>
          취소
        </button>
      </div>
      {save.isError && (
        <p role="alert" className="text-sm text-red-600">
          면적을 저장하지 못했어요.{' '}
          {isNotFound(save.error) ? '다른 면적을 골라 주세요' : watchErrorMessage(save.error)}
        </p>
      )}
    </div>
  )
}
