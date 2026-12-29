import { useQuery } from '@tanstack/react-query'
import { Link, Outlet } from 'react-router'
import { meQuery } from '../api/queries'
import { AuthMenu } from './AuthMenu'
import { ScrollToTop } from './ScrollToTop'

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <ScrollToTop />
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-2 px-4">
          <Link to="/" className="shrink-0 text-lg font-bold tracking-tight text-slate-900">
            Dream APT
          </Link>
          <nav aria-label="주요 메뉴" className="ml-auto flex min-w-0 items-center gap-0.5 sm:gap-1">
            <Link
              to="/map"
              className="shrink-0 rounded-md px-1.5 py-1.5 sm:px-3 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              지도
            </Link>
            <AuthMenu />
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <Outlet />
      </main>
      <footer className="border-t border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
        출처: 국토교통부 아파트 매매 실거래가 상세 자료 (서울). 해제된 거래는 제외합니다. 매일 아침 갱신합니다.
        <p className="mt-3">
          <Link to="/privacy" className="inline-block px-3 py-1.5 underline-offset-2 hover:underline">
            개인정보 처리방침
          </Link>
        </p>
        <AccountLink />
      </footer>
    </div>
  )
}

/** 하단의 "내 계정" 링크. 좁은 화면(sm 미만)에서만 보인다. 넓은 화면은 헤더에 같은 링크가 있다 (AuthMenu) */
function AccountLink() {
  const me = useQuery(meQuery)
  if (!me.data) return null
  return (
    <p className="mt-3 sm:hidden">
      <Link to="/account" className="inline-block px-3 py-1.5 text-sm font-medium text-slate-600 underline-offset-2 hover:underline">
        내 계정
      </Link>
    </p>
  )
}
