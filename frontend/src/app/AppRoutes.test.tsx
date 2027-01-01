import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockApi } from '../test/mockApi'
import { renderWithProviders } from '../test/render'
import { AppRoutes } from './AppRoutes'

// jsdom에서는 지도를 그리지 않는다
vi.mock('../components/MapView', () => ({ MapView: () => <div data-testid="map" /> }))

describe('AppRoutes', () => {
  it('/ 는 검색창과 지도가 있는 첫 화면을 공통 레이아웃 안에 보여준다', () => {
    renderWithProviders(<AppRoutes />, { route: '/' })

    expect(screen.getByRole('heading', { name: '주변 단지' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: '단지명 또는 동' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dream APT' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('link', { name: '지도' })).not.toBeInTheDocument()
    expect(screen.getByText(/출처: 국토교통부/)).toBeInTheDocument()
  })

  it('옛 지도 주소(/map)는 쿼리를 그대로 들고 첫 화면으로 replace한다', async () => {
    const server = mockApi({
      '/api/complexes/nearby': { body: { lat: 37.5, lng: 127.1, radius: 2000, totalCount: 0, items: [] } },
    })
    renderWithProviders(<AppRoutes />, { entries: ['/privacy', '/map?lat=37.5&lng=127.1&r=2000'] })

    expect(await screen.findByText('반경 안에 단지가 없어요')).toBeInTheDocument()
    expect(screen.getByTestId('map')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/?lat=37.5&lng=127.1&r=2000')
    expect(server.to('/api/complexes/nearby').map((url) => url.searchParams.get('radius'))).toEqual(['2000'])
    // 뒤로 가면 /map을 거쳐 다시 튕기지 않고 그 전 화면으로 간다
    fireEvent.click(screen.getByTestId('history-back'))
    expect(screen.getByTestId('location')).toHaveTextContent('/privacy')
  })

  it('단지 상세는 경로의 aptSeq로 단지를 불러온다', async () => {
    const server = mockApi({ '/api/complexes/11710-1234': { status: 404, body: { status: 404 } } })
    renderWithProviders(<AppRoutes />, { route: '/complexes/11710-1234?area=85' })

    expect(await screen.findByText('단지를 찾을 수 없어요')).toBeInTheDocument()
    expect(server.to('/api/complexes/11710-1234')).toHaveLength(1)
  })

  it('구 거래량은 경로의 sggCd로 거래량을 불러온다', async () => {
    const server = mockApi({ '/api/regions/11710/monthly': { status: 404, body: { status: 404 } } })
    renderWithProviders(<AppRoutes />, { route: '/regions/11710' })

    expect(await screen.findByText('구를 찾을 수 없어요')).toBeInTheDocument()
    expect(server.to('/api/regions/11710/monthly')).toHaveLength(1)
  })

  it('/simulator 는 갈아타기 시뮬레이터를 보여준다', () => {
    renderWithProviders(<AppRoutes />, { route: '/simulator' })

    expect(screen.getByRole('heading', { name: '갈아타기 시뮬레이터' })).toBeInTheDocument()
  })

  it('없는 경로는 404 안내를 보여준다', () => {
    renderWithProviders(<AppRoutes />, { route: '/no/such/page' })

    expect(screen.getByText('페이지를 찾을 수 없어요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '단지 검색으로 가기' })).toHaveAttribute('href', '/')
  })
})
