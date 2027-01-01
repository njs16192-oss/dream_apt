import { useQuery } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { complexSearchQuery } from '../api/queries'
import { searchTerm } from './searchTerm'
import { useDebouncedValue } from './useDebouncedValue'

/** 입력을 멈춘 뒤 검색을 요청하기까지 기다리는 시간 */
const DEBOUNCE_MS = 300
/** 1글자 검색은 걸리는 단지가 많아 가장 무겁고, 목록도 고르는 데 도움이 안 된다 */
const MIN_TERM_LENGTH = 2

/** 요청할 검색어. 끝의 자모(조합 중인 글자)를 뗀 뒤 2글자가 안 되면 null */
function suggestTerm(input: string): string | null {
  const term = searchTerm(input)
  return term !== null && term.length >= MIN_TERM_LENGTH ? term : null
}

/**
 * 단지 자동완성의 상태: 입력값, 목록을 펼쳤는지, 검색 결과. 그리는 쪽은 ComplexCombobox다.
 * 입력은 URL에 쓰지 않는다. 고르기 전에는 지도와 주소가 그대로다.
 * @param urlQ 옛 검색 링크(/?q=…)의 검색어. 이 값으로 들어오거나 뒤로 가기로 돌아오면 입력창에 넣고 목록을 펼친다
 */
export function useComplexSearch(urlQ: string, sggCd: string | null) {
  const [input, setInput] = useState(urlQ)
  const [open, setOpen] = useState(urlQ !== '')

  // URL의 q가 바뀌면 입력창을 맞춘다. 이펙트로 하면 지난 입력값이 한 번 그려지므로 그리는 중에 바꾼다
  const [seenQ, setSeenQ] = useState(urlQ)
  if (urlQ !== seenQ) {
    setSeenQ(urlQ)
    setInput(urlQ)
    setOpen(urlQ !== '')
  }

  const wanted = suggestTerm(input)
  const term = suggestTerm(useDebouncedValue(input, DEBOUNCE_MS))
  const query = useQuery({ ...complexSearchQuery(term ?? '', sggCd), enabled: open && term !== null })

  const change = useCallback((value: string) => {
    setInput(value)
    setOpen(true)
  }, [])
  const reopen = useCallback(() => setOpen(true), [])
  const close = useCallback(() => setOpen(false), [])
  /** 단지를 골랐거나 다른 곳으로 옮겼을 때: 입력창을 비우고 닫는다 */
  const reset = useCallback(() => {
    setInput('')
    setOpen(false)
  }, [])

  return {
    input,
    query,
    /** 목록(또는 "결과 없음" 안내)이 화면에 펼쳐져 있는가 */
    expanded: open && wanted !== null && term !== null,
    /** 지금 입력값의 결과가 아직 아니다. 이전 목록은 흐리게 보이고 고를 수 없다 */
    stale: wanted !== term || query.isPlaceholderData,
    change,
    reopen,
    close,
    reset,
  }
}

export type ComplexSearch = ReturnType<typeof useComplexSearch>
