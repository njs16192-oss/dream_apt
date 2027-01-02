import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Schemas } from '../api/client'
import { AppRoutes } from '../app/AppRoutes'
import { mockApi, type MockResponse } from '../test/mockApi'
import { renderWithProviders } from '../test/render'

vi.mock('./MapView', () => ({ MapView: () => <div data-testid="map" /> }))

const HOME = '/api/me/home'
const TARGETS = '/api/me/targets'

const HELIO: Schemas['TargetHome'] = {
  aptSeq: '11710-8865',
  name: '헬리오시티',
  sggName: '송파구',
  areaGroup: 85,
  estimate: { amount: 245000, months: 6, count: 9, fewTrades: false, provisional: false },
}
const PARKRIO: Schemas['TargetHome'] = { ...HELIO, aptSeq: '11710-6346', name: '파크리오', areaGroup: 60, estimate: null }

function detail({ aptSeq, name }: Schemas['TargetHome'], areas: number[]): Schemas['ComplexDetail'] {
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
    areaGroups: areas.map((areaGroup) => ({
      areaGroup,
      exclusiveAreas: [areaGroup],
      tradeCount: 50,
      bulkCount: 0,
      lastDealDate: '2026-09-18',
      lastDealAmount: 245000,
    })),
  }
}

/** 서버처럼 내 집 하나를 들고 있는다. save·remove로 실패나 지연을 끼워 넣는다 */
function setup(
  initial: Schemas['TargetHome'] | null,
  options: { save?: () => MockResponse | Promise<MockResponse>; remove?: () => MockResponse; helioAreas?: number[] } = {},
) {
  let home = initial
  const server = mockApi({
    'GET /api/me': { body: { id: 1, email: 'user@example.com', role: 'USER' } },
    '/api/me/watchlist': { body: [] },
    [TARGETS]: () => ({ body: { baseDate: '2026-10-25', provisionalFrom: '2026-09', home, targets: [] } }),
    [`PUT ${HOME}`]: async (_url, request) => {
      const { aptSeq, areaGroup } = JSON.parse(await request.clone().text())
      const result = (await options.save?.()) ?? { status: 204 }
      if (result.status === 204) home = { ...(aptSeq === HELIO.aptSeq ? HELIO : PARKRIO), areaGroup }
      return result
    },
    [`DELETE ${HOME}`]: () => {
      const result = options.remove?.() ?? { status: 204 }
      if (result.status === 204) home = null
      return result
    },
    '/api/complexes': {
      body: [PARKRIO].map(({ aptSeq, name }) => ({
        aptSeq,
        name,
        sggCd: '11710',
        sggName: '송파구',
        umdName: '신천동',
        buildYear: 2008,
        lat: null,
        lng: null,
        recentTradeCount: 12,
      })),
    },
    [`/api/complexes/${HELIO.aptSeq}`]: { body: detail(HELIO, options.helioAreas ?? [60, 85]) },
    [`/api/complexes/${PARKRIO.aptSeq}`]: { body: detail(PARKRIO, [60, 85]) },
  })
  renderWithProviders(<AppRoutes />, { route: '/watchlist' })
  return server
}

const card = async () => within(await screen.findByRole('region', { name: '내 집' }))
const areaSelect = () => screen.findByRole('combobox', { name: '내 집 면적' })
const button = (name: string) => screen.getByRole('button', { name })

async function pickParkrio() {
  await userEvent.type(await screen.findByRole('combobox', { name: '내 집 단지명 또는 동' }), '파크리오')
  await userEvent.click(await screen.findByRole('option', { name: /파크리오/ }))
}

describe('HomeCard', () => {
  it('저장한 집과 예상가를 보여 주고, 단지 이름은 그 면적의 상세로 간다', async () => {
    setup(HELIO)
    const home = await card()
    expect(home.getByRole('link', { name: '헬리오시티' })).toHaveAttribute('href', '/complexes/11710-8865?area=85')
    expect(home.getByText('송파구')).toBeInTheDocument()
    expect(home.getByText(/전용 85㎡/)).toBeInTheDocument()
    expect(home.getByText('예상가 24억 5,000만')).toBeInTheDocument()
    expect(home.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('예상가가 없으면 최근 1년 거래가 없다고 알린다', async () => {
    setup({ ...HELIO, estimate: null })
    expect((await card()).getByText('최근 1년 거래가 없어요')).toBeInTheDocument()
  })

  it('저장한 집이 없으면 안내와 검색창을 보여 준다', async () => {
    setup(null)
    const home = await card()
    expect(home.getByText('내 집을 저장하면 관심단지와 가격 차이를 비교할 수 있어요.')).toBeInTheDocument()
    expect(home.getByRole('combobox', { name: '내 집 단지명 또는 동' })).toBeInTheDocument()
    expect(home.queryByRole('button')).not.toBeInTheDocument()
  })

  it('면적을 직접 고르기 전에는 저장할 수 없고, 단지와 면적만 보낸다', async () => {
    const server = setup(null)
    await pickParkrio()

    const select = await areaSelect()
    expect(select).toHaveDisplayValue('면적을 고르세요')
    expect(button('저장')).toBeDisabled()
    await userEvent.click(button('저장'))
    expect(server.callsTo('PUT', HOME)).toHaveLength(0)

    await userEvent.selectOptions(select, '85')
    expect(server.callsTo('PUT', HOME)).toHaveLength(0)
    await userEvent.click(button('저장'))

    expect(await screen.findByRole('link', { name: '파크리오' })).toHaveAttribute('href', '/complexes/11710-6346?area=85')
    const calls = server.callsTo('PUT', HOME)
    expect(calls).toHaveLength(1)
    expect(JSON.parse(calls[0].body)).toEqual({ aptSeq: '11710-6346', areaGroup: 85 })
  })

  it('바꾸기는 지금 집에서 시작하고, 단지를 바꾸면 면적을 다시 고르게 한다', async () => {
    const server = setup(HELIO)
    await userEvent.click((await card()).getByRole('button', { name: '내 집 바꾸기' }))
    expect(await areaSelect()).toHaveValue('85')

    await pickParkrio()
    await waitFor(async () => expect(await areaSelect()).toHaveDisplayValue('면적을 고르세요'))
    expect(button('저장')).toBeDisabled()
    await userEvent.selectOptions(await areaSelect(), '60')
    await userEvent.click(button('저장'))

    expect(await screen.findByRole('link', { name: '파크리오' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '취소' })).not.toBeInTheDocument()
    expect(JSON.parse(server.callsTo('PUT', HOME)[0].body)).toEqual({ aptSeq: '11710-6346', areaGroup: 60 })
  })

  it('취소하면 저장하지 않고, 다시 열면 저장된 집에서 시작한다', async () => {
    const server = setup(HELIO)
    await userEvent.click((await card()).getByRole('button', { name: '내 집 바꾸기' }))
    await userEvent.selectOptions(await areaSelect(), '60')
    await userEvent.click(button('취소'))

    expect(screen.getByText(/전용 85㎡/)).toBeInTheDocument()
    expect(server.callsTo('PUT', HOME)).toHaveLength(0)
    await userEvent.click(button('내 집 바꾸기'))
    expect(await areaSelect()).toHaveValue('85')
  })

  it('저장해 둔 면적이 단지에서 사라졌으면 다른 면적을 고른 것처럼 보이지 않는다', async () => {
    setup(HELIO, { helioAreas: [60] })
    await userEvent.click((await card()).getByRole('button', { name: '내 집 바꾸기' }))
    expect(await areaSelect()).toHaveDisplayValue('면적을 고르세요')
    expect(button('저장')).toBeDisabled()
  })

  it('저장하는 동안에는 다시 누를 수 없다', async () => {
    let respond: (value: MockResponse) => void = () => {}
    const response = new Promise<MockResponse>((resolve) => (respond = resolve))
    setup(HELIO, { save: () => response })
    await userEvent.click((await card()).getByRole('button', { name: '내 집 바꾸기' }))
    await userEvent.selectOptions(await areaSelect(), '60')
    await userEvent.click(button('저장'))

    expect(await screen.findByRole('button', { name: '저장 중…' })).toBeDisabled()
    expect(button('취소')).toBeDisabled()
    respond({ status: 204 })
    // 면적 글자는 고르는 칸의 option에도 있다. 카드가 바뀐 뒤에 본다
    await screen.findByRole('button', { name: '내 집 바꾸기' })
    expect(screen.getByText(/전용 60㎡/)).toBeInTheDocument()
  })

  it.each([
    [500, '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'],
    [404, '저장할 수 없는 집이에요. 다른 단지나 면적을 골라 주세요.'],
  ])('저장이 %i이면 고른 값을 남기고 알린다. 다시 고르면 오류를 지운다', async (status, message) => {
    setup(HELIO, { save: () => ({ status, body: { status } }) })
    await userEvent.click((await card()).getByRole('button', { name: '내 집 바꾸기' }))
    await userEvent.selectOptions(await areaSelect(), '60')
    await userEvent.click(button('저장'))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(await areaSelect()).toHaveValue('60')
    await userEvent.selectOptions(await areaSelect(), '85')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('삭제하면 다시 고르는 화면이 된다', async () => {
    const server = setup(HELIO)
    await userEvent.click((await card()).getByRole('button', { name: '내 집 삭제' }))
    expect(await screen.findByRole('combobox', { name: '내 집 단지명 또는 동' })).toBeInTheDocument()
    expect(server.callsTo('DELETE', HOME)).toHaveLength(1)
  })

  it('삭제에 실패하면 집을 그대로 두고 알린다', async () => {
    setup(HELIO, { remove: () => ({ status: 500, body: { status: 500 } }) })
    await userEvent.click((await card()).getByRole('button', { name: '내 집 삭제' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('삭제하지 못했어요')
    expect(screen.getByRole('link', { name: '헬리오시티' })).toBeInTheDocument()
  })

  it('저장 중 세션이 끝났으면(401) 로그인 화면으로 간다', async () => {
    setup(HELIO, { save: () => ({ status: 401, body: { status: 401 } }) })
    await userEvent.click((await card()).getByRole('button', { name: '내 집 바꾸기' }))
    await areaSelect()
    await userEvent.click(button('저장'))
    expect(await screen.findByRole('heading', { name: '로그인' })).toBeInTheDocument()
  })
})
