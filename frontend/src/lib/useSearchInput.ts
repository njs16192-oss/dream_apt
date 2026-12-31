import { useCallback, useEffect, useRef, useState } from 'react'
import type { SetURLSearchParams } from 'react-router'

/** 입력을 멈춘 뒤 URL에 쓰기까지 기다리는 시간 */
const DEBOUNCE_MS = 300

/**
 * 검색 입력창과 URL의 q를 맞춘다. 기준은 URL이고, 입력창만 로컬 state다.
 * - 입력 → URL: 300ms 뒤 replace로 쓴다. 지웠을 때는 바로 쓴다
 * - URL → 입력: 뒤로 가기처럼 URL이 바깥에서 바뀌면 입력창을 URL 값으로 맞춘다
 */
export function useSearchInput(urlQ: string, setParams: SetURLSearchParams) {
  const [input, setInput] = useState(urlQ)
  // 마지막으로 이 화면이 URL에 쓴 q. URL의 q가 이것과 다르면 바깥에서 바뀐 것이다.
  // 비교 없이 URL → 입력을 따라가게 하면, 입력 → URL → 입력으로 되돌아오는 동안 사용자가 친 글자를 덮어쓴다.
  const lastWrittenQ = useRef(urlQ)

  useEffect(() => {
    if (urlQ !== lastWrittenQ.current) {
      lastWrittenQ.current = urlQ
      setInput(urlQ)
    }
  }, [urlQ])

  const writeQ = useCallback(
    (next: string) => {
      if (next === lastWrittenQ.current) return
      lastWrittenQ.current = next
      setParams(
        (prev) => {
          const updated = new URLSearchParams(prev)
          if (next) updated.set('q', next)
          else updated.delete('q')
          return updated
        },
        { replace: true },
      )
    },
    [setParams],
  )

  // 입력 → URL. 타이머는 지금 입력값으로만 건다. 기다리는 사이 URL의 q가 바깥에서 바뀌면 위 effect가 입력창을 맞추고,
  // 입력값이 바뀌면서 타이머가 취소되므로 지난 검색어가 다시 쓰이지 않는다.
  // setParams는 URL이 바뀔 때마다 새 함수라 이 effect도 그때 다시 돈다. 그래서 여기서 바로 쓰면 안 된다:
  // 아직 URL을 따라가지 못한 입력값으로 방금 바뀐 URL을 덮어쓴다
  useEffect(() => {
    const timer = setTimeout(() => writeQ(input.trim()), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [input, writeQ])

  const changeInput = useCallback(
    (value: string) => {
      setInput(value)
      // 지웠으면 기다리지 않는다. 이전 결과가 남아 보이지 않게
      if (value.trim() === '') writeQ('')
    },
    [writeQ],
  )

  /**
   * 입력창을 비우고 URL에 쓰려던 입력을 버린다. URL의 q는 부르는 쪽이 다른 값과 함께 한 번에 지운다.
   * 아직 URL에 쓰지 않은 입력은 URL의 q가 바뀌지 않아 위 effect가 비우지 못한다 (글자를 치고 바로 지도를 누른 경우)
   */
  const discardInput = useCallback(() => {
    lastWrittenQ.current = ''
    setInput('')
  }, [])

  return { input, changeInput, discardInput }
}
