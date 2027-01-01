import { useState } from 'react'

/**
 * 링크 복사 버튼. path는 sharePath가 만든, 현금과 대출이 빠진 주소만 받는다.
 * 복사할 수 없는 환경(http 주소, 권한 거부)이면 직접 복사하도록 같은 링크를 보여 준다.
 */
export function ShareButton({ path }: { path: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  const url = new URL(path, window.location.origin).href

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setResult('copied')
    } catch {
      setResult('failed')
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={copy}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
      >
        링크 복사
      </button>
      <p role="status" className="text-sm text-slate-600">
        {result === 'copied' && '복사했어요. 현금과 대출은 링크에 넣지 않았어요.'}
        {result === 'failed' && '복사하지 못했어요. 아래 링크를 직접 복사해 주세요. 현금과 대출은 빠져 있어요.'}
      </p>
      {result === 'failed' && (
        <input
          readOnly
          aria-label="공유 링크"
          value={url}
          onFocus={(event) => event.target.select()}
          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700"
        />
      )}
    </div>
  )
}
