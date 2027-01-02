import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Link } from 'react-router'
import { isNotFound, type Schemas } from '../api/client'
import { useDeleteHome, useSaveHome } from '../api/home'
import { complexDetailQuery } from '../api/queries'
import { formatArea } from '../lib/format'
import type { SimulatorHome } from '../lib/simulatorParams'
import { estimateLabel } from '../lib/target'
import { HomePicker } from './HomePicker'

const SECONDARY_BUTTON =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'

/** 내 집 카드. 저장한 집이 없으면 바로 고르게 하고, 있으면 예상가와 바꾸기·삭제를 보여 준다 */
export function HomeCard({ home }: { home: Schemas['TargetHome'] | null }) {
  const [editing, setEditing] = useState(false)
  if (home === null) return <HomeEditor home={null} />
  if (editing) return <HomeEditor home={home} onClose={() => setEditing(false)} />
  return <SavedHome home={home} onEdit={() => setEditing(true)} />
}

function SavedHome({ home, onEdit }: { home: Schemas['TargetHome']; onEdit: () => void }) {
  const headingId = useId()
  const remove = useDeleteHome()
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 break-keep wrap-break-word"
    >
      <h2 id={headingId} className="font-semibold text-slate-900">
        내 집
      </h2>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p>
            <Link
              to={`/complexes/${home.aptSeq}?area=${home.areaGroup}`}
              className="text-lg font-semibold text-slate-900 underline-offset-2 hover:underline"
            >
              {home.name}
            </Link>
            <span className="ml-2 text-sm text-slate-500">{home.sggName}</span>
          </p>
          <p className="text-sm text-slate-600">{formatArea(home.areaGroup)}</p>
          <p className="mt-1 text-slate-900 tabular-nums">{estimateLabel(home.estimate)}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="내 집 바꾸기" onClick={onEdit} disabled={remove.isPending} className={SECONDARY_BUTTON}>
            바꾸기
          </button>
          <button
            type="button"
            aria-label="내 집 삭제"
            onClick={() => remove.mutate()}
            disabled={remove.isPending}
            className={SECONDARY_BUTTON}
          >
            삭제
          </button>
        </div>
      </div>
      {remove.isError && (
        <p role="alert" className="text-sm text-red-600">
          삭제하지 못했어요. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </section>
  )
}

/**
 * 단지와 면적을 고르고 저장을 눌러야 요청이 나간다. 면적은 대신 고르지 않는다.
 * onClose가 있으면(바꾸는 중) 취소할 수 있고, 저장하면 닫힌다. 처음 저장할 때는 home이 생기면서 카드가 바뀐다
 */
function HomeEditor({ home, onClose }: { home: Schemas['TargetHome'] | null; onClose?: () => void }) {
  const [draft, setDraft] = useState<SimulatorHome | null>(home && { aptSeq: home.aptSeq, areaGroup: home.areaGroup })
  const detail = useQuery({ ...complexDetailQuery(draft?.aptSeq ?? ''), enabled: draft !== null })
  const save = useSaveHome()
  // 단지에 있는 면적일 때만 저장한다. 저장해 둔 면적도 거래가 모두 해제되면 목록에서 사라진다
  const areaGroup = detail.data?.areaGroups.find((group) => group.areaGroup === draft?.areaGroup)?.areaGroup

  function change(next: SimulatorHome) {
    save.reset()
    setDraft(next)
  }

  function submit() {
    if (draft === null || areaGroup === undefined) return
    save.mutate({ aptSeq: draft.aptSeq, areaGroup }, { onSuccess: onClose })
  }

  return (
    <HomePicker
      title="내 집"
      description={home === null ? '내 집을 저장하면 관심단지와 가격 차이를 비교할 수 있어요.' : undefined}
      home={draft}
      detail={detail}
      onChange={change}
    >
      {(draft !== null || onClose) && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={submit}
            disabled={areaGroup === undefined || save.isPending}
            className="rounded-lg bg-blue-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {save.isPending ? '저장 중…' : '저장'}
          </button>
          {onClose && (
            <button type="button" onClick={onClose} disabled={save.isPending} className={SECONDARY_BUTTON}>
              취소
            </button>
          )}
        </div>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-red-600">
          {isNotFound(save.error)
            ? '저장할 수 없는 집이에요. 다른 단지나 면적을 골라 주세요.'
            : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'}
        </p>
      )}
    </HomePicker>
  )
}
