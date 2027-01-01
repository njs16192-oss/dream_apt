import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../app/AppRoutes'
import { mockApi, type MockResponse } from '../test/mockApi'
import { renderWithProviders } from '../test/render'

vi.mock('../components/MapView', () => ({ MapView: () => <div data-testid="map" /> }))

const ME = { id: 1, email: 'user@example.com', role: 'USER' }
const WITHDRAWAL = '/api/me/withdrawal'

const header = () => within(screen.getByRole('banner'))
const footer = () => within(screen.getByRole('contentinfo'))

function mockLoggedIn(withdrawal: MockResponse = { status: 204 }) {
  return mockApi({
    'GET /api/me': { body: ME },
    [`POST ${WITHDRAWAL}`]: withdrawal,
    '/api/regions': { body: [] },
  })
}

async function submitPassword(password: string) {
  await userEvent.type(await screen.findByLabelText('비밀번호 확인'), password)
  await userEvent.click(screen.getByRole('button', { name: '탈퇴하기' }))
}

/** 지나간 주소를 모두 적는다. 로그인 화면을 거쳤는지 확인용 */
function LocationLog({ log }: { log: string[] }) {
  const location = useLocation()
  useEffect(() => {
    log.push(location.pathname)
  }, [location, log])
  return null
}

beforeEach(() => {
  document.cookie = 'XSRF-TOKEN=t; path=/'
})

describe('내 계정 화면', () => {
  it('이메일과, 탈퇴하면 지워지는 것·되돌릴 수 없다는 안내를 보여준다', async () => {
    mockLoggedIn()
    renderWithProviders(<AppRoutes />, { route: '/account' })

    expect(await screen.findByRole('heading', { name: '내 계정' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByText(ME.email)).toBeInTheDocument()
    const section = within(screen.getByRole('region', { name: '회원 탈퇴' }))
    expect(section.getByText(/되돌릴 수 없습니다/)).toBeInTheDocument()
    expect(section.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '계정 (이메일, 비밀번호)',
      '내 집',
      '관심단지와 목표 면적',
      '알림',
    ])
  })

  it('비로그인이면 로그인 화면으로 보내고, 로그인 뒤 돌아온다', async () => {
    mockApi({})
    renderWithProviders(<AppRoutes />, { route: '/account' })

    expect(await screen.findByRole('heading', { name: '로그인' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/login?next=%2Faccount')
  })
})

describe('회원 탈퇴', () => {
  it('성공하면 로그인 화면을 거치지 않고 첫 화면으로 가고 헤더가 비로그인으로 바뀐다', async () => {
    const server = mockLoggedIn()
    const log: string[] = []
    renderWithProviders(
      <>
        <AppRoutes />
        <LocationLog log={log} />
      </>,
      { route: '/account' },
    )

    await submitPassword('password123')

    expect(await header().findByRole('link', { name: '로그인' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '주변 단지' })).toBeInTheDocument()
    expect(header().queryByText('내 계정')).not.toBeInTheDocument()
    expect(footer().queryByRole('link', { name: '내 계정' })).not.toBeInTheDocument()
    expect(log).toEqual(['/account', '/'])
    const [call] = server.callsTo('POST', WITHDRAWAL)
    expect(JSON.parse(call.body)).toEqual({ password: 'password123' })
    expect(call.headers.get('X-XSRF-TOKEN')).toBe('t')
  })

  it('비밀번호가 틀리면(400) 문구를 보여주고 로그인 상태로 남는다', async () => {
    mockLoggedIn({ status: 400, body: { status: 400, detail: '비밀번호가 맞지 않습니다' } })
    renderWithProviders(<AppRoutes />, { route: '/account' })

    await submitPassword('wrong')

    expect(await screen.findByRole('alert')).toHaveTextContent('비밀번호가 맞지 않습니다')
    expect(screen.getByTestId('location')).toHaveTextContent('/account')
    expect(header().getByText('내 계정')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '탈퇴하기' })).toBeEnabled()
  })

  it('횟수 제한(429)이면 서버의 안내를 그대로 보여준다', async () => {
    const detail = '요청이 너무 많습니다. 180초 뒤에 다시 시도해 주세요'
    mockLoggedIn({ status: 429, body: { status: 429, detail } })
    renderWithProviders(<AppRoutes />, { route: '/account' })

    await submitPassword('wrong')

    expect(await screen.findByRole('alert')).toHaveTextContent(detail)
  })

  it('세션이 끝났으면(401) 로그인 화면으로 보낸다', async () => {
    mockLoggedIn({ status: 401, body: { status: 401 } })
    renderWithProviders(<AppRoutes />, { route: '/account' })

    await submitPassword('password123')

    expect(await screen.findByRole('heading', { name: '로그인' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/login?next=%2Faccount')
  })

  it('비밀번호가 비었으면 요청하지 않는다', async () => {
    const server = mockLoggedIn()
    renderWithProviders(<AppRoutes />, { route: '/account' })

    await userEvent.click(await screen.findByRole('button', { name: '탈퇴하기' }))

    expect(screen.getByText('비밀번호를 입력해 주세요')).toBeInTheDocument()
    expect(server.callsTo('POST', WITHDRAWAL)).toHaveLength(0)
  })
})

describe('내 계정으로 가는 길', () => {
  it('로그인했으면 헤더의 내 계정 링크와, 좁은 화면에서만 보이는 하단 링크가 /account로 간다', async () => {
    mockLoggedIn()
    renderWithProviders(<AppRoutes />, { route: '/' })

    const headerLink = await header().findByRole('link', { name: '내 계정' })
    expect(headerLink).toHaveAttribute('href', '/account')
    expect(headerLink).toHaveClass('hidden', 'sm:block')
    const link = footer().getByRole('link', { name: '내 계정' })
    expect(link).toHaveAttribute('href', '/account')
    // jsdom은 CSS를 적용하지 않으므로 클래스로 확인한다
    expect(link.parentElement).toHaveClass('sm:hidden')
  })

  it('비로그인이면 하단에 내 계정 링크가 없다', async () => {
    mockApi({ '/api/regions': { body: [] } })
    renderWithProviders(<AppRoutes />, { route: '/' })

    await header().findByRole('link', { name: '로그인' })
    expect(footer().queryByRole('link', { name: '내 계정' })).not.toBeInTheDocument()
  })
})
