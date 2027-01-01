import type { Schemas } from '../api/client'
import type { MoveAmounts } from '../api/queries'
import { formatDate, formatManwon } from '../lib/format'

type Props = {
  estimate: Schemas['MoveEstimate']
  /** estimate를 계산할 때 보낸 금액. 지금 칸에 적힌 값이 아니라야 항목의 합과 총액이 늘 맞는다 */
  amounts: MoveAmounts
}

/** 필요한 돈과 항목별 금액. 총액은 서버가 계산한 값을 그대로 쓴다 (ADR 013 ④) */
export function MoveCostResult({ estimate, amounts }: Props) {
  const { from, to, cost } = estimate
  if (cost === null || from.price === null || to.price === null) {
    const missing = [from.price === null && '지금 집', to.price === null && '목표 집'].filter(Boolean).join('과 ')
    return (
      <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        {missing}의 예상가가 없어요. 아래에 가격을 입력하면 계산해요.
      </p>
    )
  }

  const notEntered = [
    amounts.fromLoan === null && '남은 대출',
    amounts.cash === null && '내 현금',
    amounts.loan === null && '새 대출',
  ].filter(Boolean)

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <p role="status" className="text-2xl font-bold text-slate-900">
        {headline(cost.requiredAmount)}
      </p>
      {notEntered.length > 0 && (
        <p className="text-sm text-slate-500">입력하지 않은 금액({notEntered.join(', ')})은 0으로 계산했어요.</p>
      )}
      <dl className="divide-y divide-slate-100 text-sm">
        <Row label="목표 집 가격" amount={to.price} />
        <Row label="지금 집 가격" amount={-from.price} />
        <Row label="지금 집에 남은 대출" amount={amounts.fromLoan} />
        <Row label="취득세" amount={cost.acquisitionTax} />
        <Row label="지방교육세" amount={cost.educationTax} />
        {cost.ruralTax > 0 && <Row label="농어촌특별세" amount={cost.ruralTax} />}
        <Row label="중개보수 (살 때)" amount={cost.buyBrokerage} />
        <Row label="중개보수 (팔 때)" amount={cost.sellBrokerage} />
        <Row label="내 현금" amount={amounts.cash === null ? null : -amounts.cash} />
        <Row label="새 대출" amount={amounts.loan === null ? null : -amounts.loan} />
      </dl>
      {cost.capitalGainsTaxNotice && (
        <Notice>지금 집 가격이 12억을 넘어 양도세가 생길 수 있어요. 위 금액에는 들어 있지 않아요.</Notice>
      )}
      {cost.luxuryHomeNotice && (
        <Notice>목표 집이 고급주택이면 취득세가 훨씬 더 나올 수 있어요. 위 금액에는 들어 있지 않아요.</Notice>
      )}
      <ul className="list-disc space-y-1 pl-4 text-xs text-slate-500">
        <li>세율과 요율은 {formatDate(cost.ruleDate)} 기준이에요.</li>
        <li>새 집을 산 뒤 기한 안에 지금 집을 파는 일시적 2주택을 가정했어요. 기한은 보통 3년, 두 집이 모두 조정대상지역이면 2년이에요.</li>
        <li>중개보수는 상한으로 계산했고 부가세는 들어 있지 않아요.</li>
        <li>대출 한도(LTV·DSR)는 계산하지 않아요. 받을 수 있는 금액은 은행에서 확인해 주세요.</li>
      </ul>
    </div>
  )
}

function headline(requiredAmount: number): string {
  if (requiredAmount > 0) return `${formatManwon(requiredAmount)} 부족해요`
  if (requiredAmount < 0) return `${formatManwon(-requiredAmount)} 남아요`
  return '딱 맞아요'
}

/** 더하는 금액은 +, 빼는 금액은 −. 입력하지 않은 금액(null)은 줄을 두지 않고, 0을 입력했으면 0으로 보여 준다 */
function Row({ label, amount }: { label: string; amount: number | null }) {
  if (amount === null) return null
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : ''
  return (
    <div className="flex justify-between gap-3 py-2">
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-medium text-slate-900 tabular-nums">
        {sign}
        {formatManwon(Math.abs(amount))}
      </dd>
    </div>
  )
}

function Notice({ children }: { children: string }) {
  return (
    <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {children}
    </p>
  )
}
