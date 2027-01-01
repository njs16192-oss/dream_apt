import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../app/AppRoutes'
import { mockApi } from '../test/mockApi'
import { renderWithProviders } from '../test/render'

vi.mock('../components/MapView', () => ({ MapView: () => <div data-testid="map" /> }))

const ME = { id: 1, email: 'user@example.com', role: 'USER' }
const footer = () => within(screen.getByRole('contentinfo'))

describe('PrivacyPage', () => {
  it('비로그인이어도 열리고, 문서 제목과 문의 메일이 있다', async () => {
    mockApi({})
    renderWithProviders(<AppRoutes />, { route: '/privacy' })

    // 비로그인으로 확인된 뒤에도 로그인 화면으로 보내지 않는다
    expect(await screen.findByRole('link', { name: '로그인' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/privacy$/)
    expect(document.title).toBe('개인정보 처리방침 · Dream APT')
    expect(screen.getByRole('link', { name: 'project408seoul@gmail.com' })).toHaveAttribute(
      'href',
      'mailto:project408seoul@gmail.com',
    )
    expect(screen.getByRole('link', { name: 'Oracle 개인정보 문의 양식 (새 탭)' })).toHaveAttribute(
      'href',
      'https://www.oracle.com/legal/data-privacy-inquiry-form/',
    )
  })
})

describe('PrivacyPage 내 집·목표 면적', () => {
  const section = (name: string) => within(screen.getByRole('heading', { level: 2, name }).closest('section')!)

  it('보관하는 정보에 내 집과 목표 면적이 있고, 금액은 보관하지 않는다고 알린다', () => {
    mockApi({})
    renderWithProviders(<AppRoutes />, { route: '/privacy' })

    const stored = section('보관하는 정보')
    expect(stored.getByText('내 집 (단지와 면적)')).toBeInTheDocument()
    expect(stored.getByText('관심단지와 목표 면적')).toBeInTheDocument()
    expect(stored.getByText(/현금, 대출, 집 가격은 계산에만 쓰고 보관하지 않습니다/)).toBeInTheDocument()
  })

  it('바뀐 내용과 이전 시행일이 남아 있고, 가장 최근 변경일이 시행일이다', () => {
    mockApi({})
    renderWithProviders(<AppRoutes />, { route: '/privacy' })

    const [latest] = section('바뀔 때').getAllByRole('listitem')
    expect(latest).toHaveTextContent('내 집·목표 면적 추가 (이전 시행일: 2026년 12월 31일)')
    const effective = screen.getByText(/^시행일: /).textContent!.replace('시행일: ', '')
    expect(latest.textContent!.startsWith(`${effective}:`)).toBe(true)
  })
})

describe('하단의 처리방침 링크', () => {
  it.each(['/', '/login', '/signup', '/map', '/privacy', '/no/such/page'])(
    '비로그인 %s: 출처 안내와 함께 있다',
    (route) => {
      mockApi({ '/api/regions': { body: [] } })
      renderWithProviders(<AppRoutes />, { route })

      expect(footer().getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute('href', '/privacy')
      expect(footer().getByText(/출처: 국토교통부.*매일 아침 갱신합니다/)).toBeInTheDocument()
    },
  )

  it('로그인한 화면에도 있다', async () => {
    mockApi({ 'GET /api/me': { body: ME } })
    renderWithProviders(<AppRoutes />, { route: '/account' })

    expect(await screen.findByRole('heading', { name: '내 계정' })).toBeInTheDocument()
    expect(footer().getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute('href', '/privacy')
  })
})
