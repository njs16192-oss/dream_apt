import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ApiError, type Schemas } from '../api/client'
import { SEARCH_LIMIT } from '../api/queries'
import type { ComplexSearch } from '../lib/useComplexSearch'
import { ComplexRow } from './ComplexRow'

type Item = Schemas['ComplexSearchItem']

type Props = {
  search: ComplexSearch
  /** 구로 좁혀 찾는 중이면 그 구 이름. 결과가 없을 때 알려 준다 */
  regionName?: string
  onSelect: (item: Item) => void
  /** 화면 읽기 프로그램이 읽는 이름. 한 화면에 검색창이 둘이면 서로 다르게 준다 */
  label?: string
  placeholder?: string
}

const NO_ITEMS: readonly Item[] = []

/**
 * 단지 검색창 + 바로 밑에 펼쳐지는 결과 목록 (WAI-ARIA combobox 패턴).
 * 포커스는 늘 입력창에 있고, ↑↓로 고른 줄은 aria-activedescendant로 알린다.
 */
export function ComplexCombobox({
  search,
  regionName,
  onSelect,
  label = '단지명 또는 동',
  placeholder = '단지명 또는 동을 입력하세요 (예: 헬리오시티 또는 가락동)',
}: Props) {
  const { input, query, expanded, stale, change, reopen, close } = search
  const inputId = useId()
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [activeSeq, setActiveSeq] = useState<string | null>(null)

  const items = query.data ?? NO_ITEMS
  const showList = expanded && !query.isError && items.length > 0
  const activeIndex = showList && !stale ? items.findIndex((item) => item.aptSeq === activeSeq) : -1
  const optionId = (item: Item) => `${listId}-${item.aptSeq}`
  const activeId = activeIndex >= 0 ? optionId(items[activeIndex]) : undefined

  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!expanded) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [expanded, close])

  // 키보드로 고른 줄이 스크롤 밖이면 보이게 한다
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  function choose(item: Item) {
    setActiveSeq(null)
    onSelect(item)
  }

  function move(step: 1 | -1) {
    if (!showList || stale) return
    // 고른 줄이 없으면 ↓는 첫 줄, ↑는 마지막 줄부터. 끝에서는 반대쪽으로 돈다
    const from = activeIndex === -1 && step === -1 ? 0 : activeIndex
    setActiveSeq(items[(from + step + items.length) % items.length].aptSeq)
  }

  function handleKeyDown(event: KeyboardEvent) {
    // 한글 조합 중의 키는 글자를 확정하는 데 쓰인다. 여기서 받으면 Enter 한 번에 단지까지 골라진다 (229: Safari)
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault()
        if (expanded) move(event.key === 'ArrowDown' ? 1 : -1)
        else reopen()
        break
      case 'Enter':
        if (activeIndex >= 0) {
          event.preventDefault()
          choose(items[activeIndex])
        }
        break
      case 'Escape':
        setActiveSeq(null)
        close()
        break
    }
  }

  return (
    <div
      ref={rootRef}
      className="relative min-w-0 flex-1"
      onBlur={(event) => {
        // Tab으로 나가면 닫는다. relatedTarget이 없으면 창을 바꾼 것이거나 바깥을 누른 것(위에서 닫는다)이다
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close()
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      {/* type="search"는 Esc를 누르면 글자까지 지우는 브라우저가 있어 text로 둔다 */}
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        value={input}
        onChange={(event) => {
          setActiveSeq(null)
          change(event.target.value)
        }}
        onClick={reopen}
        onKeyDown={handleKeyDown}
        maxLength={50}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-ellipsis outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
      />
      {expanded && (
        // 지도 위로 펼친다. 헤더(z-10)보다는 아래. 높이를 묶어 모바일 키보드가 올라와도 목록이 보이고 안에서 스크롤된다
        <div className="absolute inset-x-0 top-full z-5 mt-1 max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-slate-300 bg-white shadow-lg sm:max-h-96">
          {showList ? (
            <>
              <ul
                id={listId}
                role="listbox"
                aria-label="검색 결과"
                aria-busy={stale}
                // 줄을 눌러도 포커스는 입력창에 남긴다
                onMouseDown={(event) => event.preventDefault()}
                className={`divide-y divide-slate-100 ${stale ? 'opacity-50 transition-opacity' : ''}`}
              >
                {items.map((item, index) => (
                  <li
                    key={item.aptSeq}
                    id={optionId(item)}
                    role="option"
                    aria-selected={index === activeIndex}
                    aria-disabled={stale || undefined}
                    onClick={() => {
                      if (stale) return
                      // 터치 화면에서는 키보드를 내려야 옮겨진 지도가 보인다
                      inputRef.current?.blur()
                      choose(item)
                    }}
                    className={`flex cursor-pointer px-3 py-2 ${index === activeIndex ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                  >
                    <ComplexRow item={item} />
                  </li>
                ))}
              </ul>
              {items.length >= SEARCH_LIMIT && (
                <p className="border-t border-slate-100 px-3 py-2 text-center text-xs text-slate-500">
                  결과가 더 있을 수 있어요. 검색어를 더 구체적으로 입력해 보세요.
                </p>
              )}
            </>
          ) : query.isError ? (
            <SearchError error={query.error} onRetry={() => query.refetch()} />
          ) : (
            <div role="status" className="px-3 py-4 text-center text-sm text-slate-600">
              {query.data === undefined || stale ? (
                '검색 중…'
              ) : (
                <>
                  <p>검색 결과가 없어요</p>
                  {regionName && <p className="mt-0.5 text-xs text-slate-500">{regionName} 안에서만 찾았어요</p>}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** 4xx는 다시 시도해도 같아서 버튼을 두지 않는다 (ErrorState와 같은 기준) */
function SearchError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const canRetry = !(error instanceof ApiError && error.status < 500)
  return (
    <div role="alert" className="px-3 py-4 text-center text-sm text-slate-600">
      <p>검색하지 못했어요</p>
      {canRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-100"
        >
          다시 시도
        </button>
      )}
    </div>
  )
}
