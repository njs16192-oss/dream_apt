import { useQuery } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import type { Schemas } from '../api/client'
import { moveEstimateQuery, type MoveAmounts } from '../api/queries'
import { formatManwon } from '../lib/format'
import { homeParam, parseSimulatorParams, type SimulatorHome } from '../lib/simulatorParams'
import { AmountField } from './AmountField'
import { ErrorState } from './ErrorState'
import { Loading } from './Loading'
import { MoveCostResult } from './MoveCostResult'

/** 필요한 돈 + 금액 입력. 두 집의 면적이 정해진 뒤에만 그린다. 금액은 URL이 기준이다 */
export function MoveCostSection({ from, to }: { from: SimulatorHome; to: SimulatorHome }) {
  const [params, setParams] = useSearchParams()
  const { fromPrice, toPrice, fromLoan, cash, loan } = parseSimulatorParams(params)
  const query = useQuery(moveEstimateQuery(homeParam(from), homeParam(to), { fromPrice, toPrice, fromLoan, cash, loan }))
  const estimate = query.data?.estimate

  /** 비우면(null) 주소에서 빼고, 0은 0으로 남긴다. 입력 과정이 뒤로 가기에 쌓이지 않게 replace */
  const setAmount = useCallback(
    (key: keyof MoveAmounts, value: number | null) =>
      setParams(
        (prev) => {
          const updated = new URLSearchParams(prev)
          if (value === null) updated.delete(key)
          else updated.set(key, String(value))
          return updated
        },
        { replace: true },
      ),
    [setParams],
  )

  let result
  if (query.isError) {
    result = <ErrorState error={query.error} onRetry={() => query.refetch()} showSearchLink={false} />
  } else if (query.data === undefined) {
    result = <Loading label="계산하는 중" />
  } else {
    result = (
      <div className={query.isPlaceholderData ? 'opacity-50 transition-opacity' : undefined} aria-busy={query.isPlaceholderData}>
        <MoveCostResult estimate={query.data.estimate} amounts={query.data.amounts} />
      </div>
    )
  }

  return (
    <>
      <section aria-labelledby="cost-heading" className="space-y-2">
        <h2 id="cost-heading" className="font-semibold text-slate-900">
          필요한 돈
        </h2>
        {result}
      </section>
      <section aria-labelledby="amounts-heading" className="space-y-3">
        <h2 id="amounts-heading" className="font-semibold text-slate-900">
          금액 입력
        </h2>
        <div className="grid items-start gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
          {/* key: 집을 바꾸면 적던 가격을 버린다. 아직 주소에 쓰기 전인 값이 새 집의 가격으로 들어가지 않게 */}
          <PriceField key={`from-${homeParam(from)}`} label="지금 집 가격" home={estimate?.from} value={fromPrice} name="fromPrice" setAmount={setAmount} />
          <PriceField key={`to-${homeParam(to)}`} label="목표 집 가격" home={estimate?.to} value={toPrice} name="toPrice" setAmount={setAmount} />
          <MoneyField label="지금 집에 남은 대출" value={fromLoan} name="fromLoan" setAmount={setAmount} />
          <MoneyField label="내 현금" value={cash} name="cash" setAmount={setAmount} />
          <MoneyField label="새 대출" value={loan} name="loan" setAmount={setAmount} />
        </div>
      </section>
    </>
  )
}

type FieldProps = {
  label: string
  value: number | null
  name: keyof MoveAmounts
  setAmount: (key: keyof MoveAmounts, value: number | null) => void
}

function MoneyField({ label, value, name, setAmount }: FieldProps) {
  const commit = useCallback((next: number | null) => setAmount(name, next), [name, setAmount])
  return <AmountField label={label} value={value} min={0} emptyHint="비워 두면 0으로 계산해요" onCommit={commit} />
}

/** 가격 칸 + 예상가와 근거. 비워 두면 예상가로 계산한다 */
function PriceField({ home, label, value, name, setAmount }: FieldProps & { home?: Schemas['EstimateHome'] }) {
  const commit = useCallback((next: number | null) => setAmount(name, next), [name, setAmount])
  const noEstimate = home !== undefined && home.estimate === null
  return (
    <div className="space-y-1">
      <AmountField
        label={label}
        value={value}
        min={1}
        emptyHint={noEstimate ? '최근 12개월 거래가 없어요. 가격을 입력해 주세요.' : '비워 두면 예상가로 계산해요'}
        highlighted={noEstimate}
        clearLabel={home?.estimate ? '예상가로 되돌리기' : undefined}
        onCommit={commit}
      />
      {home?.estimate && <p className="text-sm text-slate-600">{estimateText(home.estimate)}</p>}
    </div>
  )
}

function estimateText({ amount, months, count, fewTrades, provisional }: Schemas['PriceEstimate']): string {
  return [
    `예상가 ${formatManwon(amount)}`,
    `최근 ${months}개월 ${count}건의 중앙값`,
    fewTrades && '거래 적음',
    provisional && '집계 중인 거래 포함',
  ]
    .filter(Boolean)
    .join(' · ')
}
