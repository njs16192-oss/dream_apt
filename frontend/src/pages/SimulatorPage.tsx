import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import type { Schemas } from '../api/client'
import { complexDetailQuery } from '../api/queries'
import { GapTrend } from '../components/GapTrend'
import { HomePicker } from '../components/HomePicker'
import { MoveCostSection } from '../components/MoveCostSection'
import { ShareButton } from '../components/ShareButton'
import { pickAreaGroup } from '../lib/complexParams'
import { homeParam, parseSimulatorParams, sharePath, withHome, type SimulatorHome } from '../lib/simulatorParams'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/**
 * 갈아타기 시뮬레이터 (ADR 013). 고른 두 집과 금액은 모두 URL이 기준이다.
 * 면적이 없거나 단지에 없는 값이면 거래 수 최다 면적으로 replace한다 (단지 상세와 같은 규칙).
 */
export function SimulatorPage() {
  const [params, setParams] = useSearchParams()
  const { from, to } = parseSimulatorParams(params)
  const fromDetail = useHomeDetail(from)
  const toDetail = useHomeDetail(to)
  useDocumentTitle('갈아타기 시뮬레이터')

  const fixedFrom = correctedHome(from, fromDetail.data)
  const fixedTo = correctedHome(to, toDetail.data)
  // 객체는 그릴 때마다 새로 만들어지므로 이펙트는 글자로 비교한다
  const fromFix = fixedFrom && homeParam(fixedFrom)
  const toFix = fixedTo && homeParam(fixedTo)

  // 두 집을 한 이펙트에서 고친다. setParams(prev => …)는 setState와 달리 쌓이지 않아서,
  // 집마다 따로 부르면 두 단지가 동시에 도착했을 때 한쪽이 사라진다
  useEffect(() => {
    if (fromFix === null && toFix === null) return
    setParams(
      (prev) => {
        const fixes = parseSimulatorParams(new URLSearchParams({ from: fromFix ?? '', to: toFix ?? '' }))
        let updated = prev
        if (fixes.from) updated = withHome(updated, 'from', fixes.from)
        if (fixes.to) updated = withHome(updated, 'to', fixes.to)
        return updated
      },
      { replace: true },
    )
  }, [fromFix, toFix, setParams])

  /** 집을 바꾼다. 뒤로 가면 이전 집으로 돌아오게 push */
  const changeHome = (side: 'from' | 'to') => (home: SimulatorHome) => setParams((prev) => withHome(prev, side, home))

  // 면적까지 확인된 두 집만 비교한다. 고치기 전의 잘못된 면적으로 요청하지 않는다
  const ready = isConfirmed(from, fromDetail.data) && isConfirmed(to, toDetail.data)
  const sameHome = ready && homeParam(from!) === homeParam(to!)
  const sharedPath = sharePath(params)

  return (
    // 좁은 화면에서 안내 문장이 단어 중간에서 꺾이지 않게 한다. 띄어쓰기 없는 긴 단지명은 넘치지 않게 꺾는다
    <div className="space-y-4 break-keep wrap-break-word">
      <div>
        <h1 className="text-xl font-bold">갈아타기 시뮬레이터</h1>
        <p className="mt-0.5 text-sm text-slate-500">지금 집을 팔고 목표 집으로 옮길 때 드는 돈을 실거래가로 계산해요</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <HomePicker title="지금 집" home={from} detail={fromDetail} onChange={changeHome('from')} />
        <HomePicker title="목표 집" home={to} detail={toDetail} onChange={changeHome('to')} />
      </div>
      {sameHome && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          두 집이 같아요. 면적이나 단지를 바꿔 보세요.
        </p>
      )}
      {ready && !sameHome && (
        <>
          <MoveCostSection from={from!} to={to!} />
          <GapTrend from={from!} to={to!} />
          {/* key: 집이나 가격이 바뀌면 "복사했어요"를 지운다. 복사한 링크는 바뀌기 전의 것이다 */}
          <ShareButton key={sharedPath} path={sharedPath} />
        </>
      )}
      {!ready && (from === null || to === null) && (
        <p className="text-sm text-slate-500">지금 집과 목표 집을 고르면 필요한 돈을 계산해요.</p>
      )}
    </div>
  )
}

/** 단지에 있는 면적까지 정해진 집인가 */
function isConfirmed(home: SimulatorHome | null, detail: Schemas['ComplexDetail'] | undefined): boolean {
  return home !== null && !!detail?.areaGroups.some((group) => group.areaGroup === home.areaGroup)
}

function useHomeDetail(home: SimulatorHome | null) {
  return useQuery({ ...complexDetailQuery(home?.aptSeq ?? ''), enabled: home !== null })
}

/** 면적을 고쳐야 하면 고친 집, 그대로 써도 되거나 아직 모르면 null */
function correctedHome(home: SimulatorHome | null, detail: Schemas['ComplexDetail'] | undefined): SimulatorHome | null {
  if (home === null || detail === undefined) return null
  const areaGroup = pickAreaGroup(detail.areaGroups, home.areaGroup === null ? null : String(home.areaGroup))
  return areaGroup === null || areaGroup === home.areaGroup ? null : { aptSeq: home.aptSeq, areaGroup }
}
