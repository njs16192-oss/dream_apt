import { useEffect, useState } from 'react'

/** value가 delayMs 동안 바뀌지 않으면 그 값이 된다. 처음 값은 기다리지 않는다 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}
