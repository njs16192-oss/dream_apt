import { useEffect, useRef, useState } from 'react'
import { readAmountInput } from '../lib/amountInput'
import { formatManwon } from '../lib/format'
import { FormField } from './FormField'

// 칸은 흰색으로 둔다. 바탕까지 노란색이면 쓸 수 없는 칸처럼 보인다
const HIGHLIGHT =
  'rounded-lg bg-amber-50 ring-8 ring-amber-50 [&_input]:border-amber-500 [&_input]:bg-white [&_p]:font-medium [&_p]:text-amber-900'

/** 입력을 멈춘 뒤 주소에 쓰기까지 기다리는 시간 */
const COMMIT_DELAY_MS = 400

type Props = {
  label: string
  /** 주소에 있는 값. null이면 입력하지 않음 */
  value: number | null
  min: 0 | 1
  /** 비운 칸 아래의 안내 */
  emptyHint: string
  /** 꼭 입력해야 계산할 수 있는 칸이면 눈에 띄게 */
  highlighted?: boolean
  /** 비우는 버튼의 글자. 없으면 버튼을 두지 않는다 */
  clearLabel?: string
  onCommit: (value: number | null) => void
}

/**
 * 만원 단위 금액 칸. 쓰는 동안은 글자를 여기에 두고, 입력을 멈추거나 칸을 떠나면 주소에 반영한다.
 * 쓸 수 없는 값이면 안내만 하고 반영하지 않는다 (readAmountInput).
 */
export function AmountField({ label, value, min, emptyHint, highlighted = false, clearLabel, onCommit }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState(toText(value))
  const input = readAmountInput(text, min)
  // 주소에 쓸 것이 없으면 undefined (오류이거나 이미 같은 값)
  const pending = input.error === undefined && input.amount !== value ? input.amount : undefined

  // 뒤로 가기 등 바깥에서 주소가 바뀌면 칸을 맞춘다. 우리가 쓴 값이 돌아온 것이면 적던 글자를 그대로 둔다
  const [seenValue, setSeenValue] = useState(value)
  if (value !== seenValue) {
    setSeenValue(value)
    if (pending !== undefined || input.error !== undefined) setText(toText(value))
  }

  useEffect(() => {
    if (pending === undefined) return
    const timer = setTimeout(() => onCommit(pending), COMMIT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [pending, onCommit])

  const commitNow = () => {
    if (pending !== undefined) onCommit(pending)
  }

  function clear() {
    setText('')
    onCommit(null)
    // 누른 버튼은 사라진다. 키보드로 쓰는 사람이 자리를 잃지 않게 칸으로 옮긴다
    rootRef.current?.querySelector('input')?.focus()
  }

  const amount = input.error === undefined ? input.amount : null
  return (
    <div ref={rootRef} className={highlighted && text === '' ? HIGHLIGHT : undefined}>
      <FormField
        label={`${label} (만원)`}
        value={text}
        onChange={setText}
        onBlur={commitNow}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commitNow()
        }}
        inputMode="numeric"
        autoComplete="off"
        maxLength={20}
        error={input.error && `${input.error} 계산에는 반영하지 않았어요.`}
        hint={amount === null ? emptyHint : formatManwon(amount)}
      />
      {clearLabel && text !== '' && (
        <button type="button" onClick={clear} className="mt-1 text-sm font-medium text-blue-700 underline-offset-2 hover:underline">
          {clearLabel}
        </button>
      )}
    </div>
  )
}

function toText(value: number | null): string {
  return value === null ? '' : String(value)
}
