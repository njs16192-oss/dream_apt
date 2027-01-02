import { useId } from 'react'
import type { Schemas } from '../api/client'
import { formatArea } from '../lib/format'

type Props = {
  /** 화면 읽기 프로그램이 읽는 이름 */
  label: string
  areaGroups: readonly Schemas['AreaGroupSummary'][]
  value: number | null
  onChange: (areaGroup: number) => void
  disabled?: boolean
}

/** 단지의 면적 고르기. 값이 없거나 단지에 없는 면적이면 "면적을 고르세요"로 둔다. 첫 면적을 고른 것처럼 보이지 않게 */
export function AreaSelect({ label, areaGroups, value, onChange, disabled }: Props) {
  const id = useId()
  const known = areaGroups.some((group) => group.areaGroup === value)
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={known ? value! : ''}
        onChange={(event) => onChange(Number(event.target.value))}
        disabled={disabled}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base"
      >
        {!known && (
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
  )
}
