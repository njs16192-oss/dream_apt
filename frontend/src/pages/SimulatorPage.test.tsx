import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Schemas } from '../api/client'
import { mockApi } from '../test/mockApi'
import { renderWithProviders } from '../test/render'
import { SimulatorPage } from './SimulatorPage'

const group = (areaGroup: number, tradeCount: number): Schemas['AreaGroupSummary'] => ({
  areaGroup,
  exclusiveAreas: [areaGroup],
  tradeCount,
  bulkCount: 0,
  lastDealDate: '2026-09-18',
  lastDealAmount: 245000,
})

function detail(aptSeq: string, name: string, areaGroups: Schemas['AreaGroupSummary'][]): Schemas['ComplexDetail'] {
  return {
    aptSeq,
    name,
    sggCd: '11710',
    sggName: '송파구',
    umdName: '가락동',
    buildYear: 2018,
    roadAddress: null,
    lat: null,
    lng: null,
    tradeCount: 100,
    bulkCount: 0,
    bulkRatio: 0,
    bulkDominant: false,
    areaGroups,
  }
}

const HELIO = detail('11710-8865', '헬리오시티', [group(60, 120), group(85, 289)])
const PARKRIO = detail('11710-6346', '파크리오', [group(60, 200), group(85, 150)])

const searchItem = ({ aptSeq, name }: Schemas['ComplexDetail']): Schemas['ComplexSearchItem'] => ({
  aptSeq,
  name,
  sggCd: '11710',
  sggName: '송파구',
  umdName: '가락동',
  buildYear: 2018,
  lat: null,
  lng: null,
  recentTradeCount: 12,
})

function setup(route: string) {
  const server = mockApi({
    '/api/complexes/11710-8865': { body: HELIO },
    '/api/complexes/11710-6346': { body: PARKRIO },
    '/api/complexes/11710-1': { body: detail('11710-1', '거래 없는 단지', []) },
    '/api/complexes': (url) => ({
      body: [HELIO, PARKRIO].filter(({ name }) => name.startsWith(url.searchParams.get('q')!)).map(searchItem),
    }),
  })
  renderWithProviders(
    <Routes>
      <Route path="/simulator" element={<SimulatorPage />} />
      <Route path="/start" element={<p>시작</p>} />
    </Routes>,
    { entries: ['/start', route] },
  )
  return server
}

const query = () => {
  const search = screen.getByTestId('location').textContent!.split('?')[1]
  return Object.fromEntries(new URLSearchParams(search))
}
const back = () => fireEvent.click(screen.getByTestId('history-back'))
const picker = (title: string) => within(screen.getByRole('region', { name: title }))
const searchBox = (title: string) => screen.getByRole('combobox', { name: `${title} 단지명 또는 동` })
const areaSelect = (title: string) => screen.findByRole('combobox', { name: `${title} 면적` })

async function choose(title: string, term: string) {
  await userEvent.type(searchBox(title), term)
  await userEvent.click(await picker(title).findByRole('option', { name: /최근 12개월/ }))
}

describe('SimulatorPage 집 고르기', () => {
  it('처음에는 검색창 두 개만 있고 단지를 요청하지 않는다', () => {
    const server = setup('/simulator')

    expect(searchBox('지금 집')).toHaveValue('')
    expect(searchBox('목표 집')).toHaveValue('')
    expect(screen.queryByRole('combobox', { name: /면적/ })).not.toBeInTheDocument()
    expect(server.requests.filter((url) => url.pathname.startsWith('/api/complexes'))).toHaveLength(0)
  })

  it('단지를 고르면 거래가 가장 많은 면적이 들어가고, 뒤로 한 번에 고르기 전으로 돌아간다', async () => {
    setup('/simulator')

    await choose('지금 집', '헬리오')

    expect(await areaSelect('지금 집')).toHaveValue('85')
    expect(query()).toEqual({ from: '11710-8865:85' })
    expect(searchBox('지금 집')).toHaveValue('')

    back()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/simulator$/)
  })

  it('목표 집을 고르면 to에 들어가고 지금 집은 그대로다', async () => {
    setup('/simulator?from=11710-8865:60')

    await choose('목표 집', '파크')

    await waitFor(() => expect(query()).toEqual({ from: '11710-8865:60', to: '11710-6346:60' }))
  })

  it('주소의 두 집을 그대로 연다', async () => {
    setup('/simulator?from=11710-8865:60&to=11710-6346:85')

    expect(await areaSelect('지금 집')).toHaveValue('60')
    expect(await areaSelect('목표 집')).toHaveValue('85')
    expect(picker('지금 집').getByText('헬리오시티')).toBeInTheDocument()
    expect(picker('목표 집').getByText('파크리오')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/simulator?from=11710-8865:60&to=11710-6346:85')
  })

  it('두 집의 면적이 모두 없거나 잘못됐으면 함께 고치고, 잘못된 주소를 history에 남기지 않는다', async () => {
    setup('/simulator?from=11710-8865:999&to=11710-6346&fromPrice=1&cash=20000')

    await waitFor(() => expect(query()).toEqual({ from: '11710-8865:85', to: '11710-6346:60', cash: '20000' }))
    back()
    expect(screen.getByTestId('location')).toHaveTextContent('/start')
  })

  it('면적을 바꾸면 그 집의 직접 입력한 가격만 지우고, 뒤로 가면 되돌아온다', async () => {
    const before = { from: '11710-8865:60', to: '11710-6346:85', fromPrice: '230000', toPrice: '295000', cash: '20000' }
    setup(`/simulator?${new URLSearchParams(before)}`)

    await userEvent.selectOptions(await areaSelect('지금 집'), '85')

    expect(query()).toEqual({ from: '11710-8865:85', to: '11710-6346:85', toPrice: '295000', cash: '20000' })
    back()
    expect(query()).toEqual(before)
  })

  it('같은 단지를 다시 고르면 면적과 가격을 그대로 둔다', async () => {
    setup('/simulator?from=11710-8865:60&fromPrice=230000')
    await areaSelect('지금 집')

    await choose('지금 집', '헬리오')

    expect(query()).toEqual({ from: '11710-8865:60', fromPrice: '230000' })
  })

  it('두 집이 같으면 알리고, 같은 단지의 다른 면적이면 알리지 않는다', async () => {
    setup('/simulator?from=11710-8865:60&to=11710-8865:60')

    expect(await screen.findByText(/두 집이 같아요/)).toBeInTheDocument()
    await userEvent.selectOptions(await areaSelect('목표 집'), '85')
    expect(screen.queryByText(/두 집이 같아요/)).not.toBeInTheDocument()
  })

  it('없는 단지는 그 칸에만 알리고 다시 고를 수 있다', async () => {
    setup('/simulator?from=11710-404:60&to=11710-6346:85')

    expect(await picker('지금 집').findByText('단지를 찾을 수 없어요')).toBeInTheDocument()
    expect(await areaSelect('목표 집')).toHaveValue('85')

    await choose('지금 집', '헬리오')
    expect(await areaSelect('지금 집')).toHaveValue('85')
  })

  it('거래 기록이 없는 단지는 면적 대신 안내를 보여준다', async () => {
    setup('/simulator?from=11710-1')

    expect(await screen.findByText(/거래 기록이 없어 비교할 수 없어요/)).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: '지금 집 면적' })).not.toBeInTheDocument()
  })
})
