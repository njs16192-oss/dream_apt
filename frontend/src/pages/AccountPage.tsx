import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { useWithdraw } from '../api/auth'
import { meQuery } from '../api/queries'
import { FormField } from '../components/FormField'
import { authErrorMessage, validateWithdraw } from '../lib/authForm'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/** 내 계정: 이메일과 회원 탈퇴. 로그인 확인은 RequireLogin이 한다 (AppRoutes) */
export function AccountPage() {
  useDocumentTitle('내 계정')
  const me = useQuery(meQuery)

  return (
    <div className="mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">내 계정</h1>
        <dl className="mt-4">
          <dt className="text-sm font-medium text-slate-700">이메일</dt>
          <dd className="mt-1 break-all text-slate-900">{me.data?.email}</dd>
        </dl>
      </div>
      <WithdrawSection />
    </div>
  )
}

function WithdrawSection() {
  const navigate = useNavigate()
  // 첫 화면으로의 이동을 다 그린 뒤 캐시를 비운다. 이유는 AuthMenu의 로그아웃과 같다
  const withdraw = useWithdraw({ onWithdrawn: () => flushSync(() => navigate('/')) })
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const found = validateWithdraw(password)
    setError(found)
    if (found || withdraw.isPending) return
    withdraw.mutate({ password })
  }

  return (
    <section aria-labelledby="withdraw-title" className="rounded-xl border border-red-200 bg-white p-4">
      <h2 id="withdraw-title" className="text-lg font-semibold text-slate-900">
        회원 탈퇴
      </h2>
      <p className="mt-2 text-sm text-slate-600">탈퇴하면 아래 정보가 모두 지워지고, 되돌릴 수 없습니다.</p>
      <ul className="mt-2 list-disc pl-5 text-sm text-slate-600">
        <li>계정 (이메일, 비밀번호)</li>
        <li>내 집</li>
        <li>관심단지와 목표 면적</li>
        <li>알림</li>
      </ul>
      <form noValidate onSubmit={submit} className="mt-4 space-y-4">
        <FormField
          label="비밀번호 확인"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value)
            setError(undefined)
          }}
          error={error}
        />
        {withdraw.isError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {authErrorMessage(withdraw.error, 'withdraw')}
          </p>
        )}
        <button
          type="submit"
          disabled={withdraw.isPending}
          className="w-full rounded-lg bg-red-700 px-4 py-2.5 font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          {withdraw.isPending ? '탈퇴 처리 중…' : '탈퇴하기'}
        </button>
      </form>
    </section>
  )
}
