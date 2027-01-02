import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Schemas } from '../api/client'
import { AppRoutes } from '../app/AppRoutes'
import { mockApi, type MockResponse } from '../test/mockApi'
import { renderWithProviders } from '../test/render'

vi.mock('../components/MapView', () => ({ MapView: () => <div data-testid="map" /> }))

const ME = { id: 1, email: 'user@example.com', role: 'USER' }
const TARGETS = '/api/me/targets'
const WATCH_PARKRIO = '/api/me/watchlist/11710-6346'
const PARKRIO_DETAIL = '/api/complexes/11710-6346'

const estimate = (amount: number, overrides: Partial<Schemas['PriceEstimate']> = {}): Schemas['PriceEstimate'] => ({
  amount,
  months: 6,
  count: 9,
  fewTrades: false,
  provisional: false,
  ...overrides,
})

const HOME: Schemas['TargetHome'] = {
  aptSeq: '11710-8865',
  name: '헬리오시티',
  sggName: '송파구',
  areaGroup: 85,
  estimate: estimate(245000),
}

function target(overrides: Partial<Schemas['TargetItem']> = {}): Schemas['TargetItem'] {
  return {
    aptSeq: '11710-6346',
    name: '파크리오',
    sggName: '송파구',
    areaGroup: 85,
    estimate: estimate(277000),
    gap: 32000,
    yearAgoGap: 27000,
    gapChange: 5000,
    ...overrides,
  }
}

/** 면적을 고르지 않은 단지 */
const EUNMA = target({
  aptSeq: '11680-1',
  name: '은마',
  sggName: '강남구',
  areaGroup: null,
  estimate: null,
  gap: null,
  yearAgoGap: null,
  gapChange: null,
})

const comparison = (home: Schemas['TargetHome'] | null, targets: Schemas['TargetItem'][]) => ({
  body: { baseDate: '2026-10-25', provisionalFrom: '2026-09', home, targets } satisfies Schemas['TargetComparison'],
})

const detail = (areas: number[]) => ({
  body: {
    aptSeq: '11710-6346',
    name: '파크리오',
    areaGroups: areas.map((areaGroup) => ({ areaGroup, exclusiveAreas: [areaGroup], tradeCount: 50, bulkCount: 0 })),
  },
})

type Routes = Parameters<typeof mockApi>[0]

function open(routes: Routes) {
  const server = mockApi({ 'GET /api/me': { body: ME }, ...routes })
  renderWithProviders(<AppRoutes />, { route: '/watchlist' })
  return server
}

const SERVER_ERROR: MockResponse = { status: 500, body: { status: 500 } }

const header = () => within(screen.getByRole('banner'))
const main = () => within(screen.getByRole('main'))
const rows = async () => within(await screen.findByRole('list', { name: '관심단지' })).getAllByRole('listitem')
/** 단지 이름이 있는 줄 */
const row = async (name: string) => {
  const found = (await rows()).find((item) => within(item).queryByRole('link', { name }))
  return within(found!)
}
const click = (element: HTMLElement) => userEvent.click(element)

describe('WatchlistPage', () => {
  it('비로그인이면 목록을 묻지 않고 로그인 화면으로 보낸다 (돌아올 곳은 next)', async () => {
    const server = mockApi({})
    renderWithProviders(<AppRoutes />, { route: '/watchlist' })

    expect(await screen.findByRole('heading', { name: '로그인' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/login?next=%2Fwatchlist')
    expect(server.to(TARGETS)).toHaveLength(0)
  })

  it('로그인 확인 중에는 목록을 묻지 않는다', async () => {
    let respond: (value: MockResponse) => void = () => {}
    const server = open({
      'GET /api/me': () => new Promise((resolve) => (respond = resolve)),
      [TARGETS]: comparison(null, []),
    })

    await vi.waitFor(() => expect(server.to('/api/me')).toHaveLength(1))
    expect(main().getByRole('status')).toBeInTheDocument()
    expect(server.to(TARGETS)).toHaveLength(0)

    respond({ body: ME })
    expect(await screen.findByText('관심단지가 없어요')).toBeInTheDocument()
    expect(server.to(TARGETS)).toHaveLength(1)
  })

  it('로그인 확인이 실패(500)하면 로그인 화면으로 보내지 않고 오류를 보여준다', async () => {
    open({ 'GET /api/me': SERVER_ERROR })
    expect(await screen.findByText('데이터를 불러오지 못했어요')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/watchlist')
  })

  it('비었으면 내 집 카드와 추가하는 방법', async () => {
    open({ [TARGETS]: comparison(null, []) })

    expect(await screen.findByText('관심단지가 없어요')).toBeInTheDocument()
    expect(main().getByRole('region', { name: '내 집' })).toBeInTheDocument()
    expect(main().getByText(/☆ 버튼을 눌러 추가하세요/)).toBeInTheDocument()
    expect(main().getByRole('link', { name: '단지 검색으로 가기' })).toHaveAttribute('href', '/')
    expect(main().getByText('0 / 50')).toBeInTheDocument()
  })

  it('목록이 500이면 다시 시도할 수 있다', async () => {
    let fail = true
    open({ [TARGETS]: () => (fail ? SERVER_ERROR : comparison(HOME, [target()])) })

    const retry = await main().findByRole('button', { name: '다시 시도' })
    fail = false
    await click(retry)
    expect(await main().findByRole('link', { name: '파크리오' })).toBeInTheDocument()
  })

  it('목록이 401(세션 만료)이면 헤더가 로그아웃 상태가 되고 로그인 화면으로 간다', async () => {
    open({ [TARGETS]: { status: 401, body: { status: 401, detail: '로그인이 필요합니다' } } })

    expect(await screen.findByRole('heading', { name: '로그인' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/login?next=%2Fwatchlist')
    expect(header().queryByText('user@example.com')).not.toBeInTheDocument()
    expect(header().queryByRole('link', { name: '관심단지' })).not.toBeInTheDocument()
  })
})

describe('목표 비교 목록', () => {
  it('받은 순서대로 가격 차이·1년 전과의 비교·예상가를 보여 주고, 단지 면적 목록은 미리 받지 않는다', async () => {
    const server = open({ [TARGETS]: comparison(HOME, [target(), EUNMA]) })

    const [parkrio, eunma] = await rows()
    expect(parkrio).toHaveTextContent('송파구')
    expect(parkrio).toHaveTextContent('전용 85㎡')
    expect(within(parkrio).getByRole('link', { name: '파크리오' })).toHaveAttribute('href', '/complexes/11710-6346?area=85')
    expect(within(parkrio).getByText('내 집보다 +3억 2,000만')).toBeInTheDocument()
    expect(within(parkrio).getByText('1년 전보다 5,000만 벌어졌어요')).toBeInTheDocument()
    expect(within(parkrio).getByText('예상가 27억 7,000만')).toBeInTheDocument()
    expect(within(eunma).getByRole('link', { name: '은마' })).toHaveAttribute('href', '/complexes/11680-1')
    expect(main().getByText('2 / 50')).toBeInTheDocument()
    expect(document.title).toBe('관심단지 · Dream APT')
    expect(main().queryByText(/최근 거래 \d/)).not.toBeInTheDocument()
    expect(server.requests.filter((url) => url.pathname.startsWith('/api/complexes/'))).toHaveLength(0)
  })

  it('시뮬레이터로 보기는 내 집에서 목표 집으로 가는 비교를 연다', async () => {
    open({ [TARGETS]: comparison({ ...HOME, areaGroup: 60 }, [target()]) })
    expect((await row('파크리오')).getByRole('link', { name: '파크리오 시뮬레이터로 보기' })).toHaveAttribute(
      'href',
      '/simulator?from=11710-8865:60&to=11710-6346:85',
    )
  })

  it('면적을 고르지 않은 단지는 면적부터 고르게 하고, 시뮬레이터 버튼이 없다', async () => {
    open({ [TARGETS]: comparison(HOME, [EUNMA]) })
    const eunma = await row('은마')
    expect(eunma.getByText('목표 면적을 고르면 가격을 보여 드려요')).toBeInTheDocument()
    expect(eunma.getByRole('button', { name: '은마 면적 고르기' })).toBeInTheDocument()
    expect(eunma.queryByRole('link', { name: /시뮬레이터/ })).not.toBeInTheDocument()
    expect(eunma.queryByText('최근 1년 거래가 없어요')).not.toBeInTheDocument()
  })

  it('내 집이 없으면 목표 예상가만 보여 준다', async () => {
    open({ [TARGETS]: comparison(null, [target({ gap: null, yearAgoGap: null, gapChange: null })]) })
    const parkrio = await row('파크리오')
    expect(parkrio.getByText('예상가 27억 7,000만')).toBeInTheDocument()
    expect(parkrio.queryByText(/내 집|1년 전/)).not.toBeInTheDocument()
    expect(parkrio.queryByRole('link', { name: /시뮬레이터/ })).not.toBeInTheDocument()
  })

  it('같은 집이면 "같은 집", 다른 집인데 차이가 0이면 "예상가가 같다"고 구분한다', async () => {
    const zero = { estimate: estimate(245000), gap: 0, yearAgoGap: 0, gapChange: 0 }
    open({
      [TARGETS]: comparison(HOME, [
        target({ ...zero, aptSeq: HOME.aptSeq, name: '헬리오시티' }),
        target(zero),
        target({ ...zero, aptSeq: '11710-1', name: '잠실엘스' }),
      ]),
    })

    const same = await row('헬리오시티')
    expect(same.getByText('내 집과 같은 집이에요')).toBeInTheDocument()
    expect(same.queryByText('내 집과 예상가가 같아요')).not.toBeInTheDocument()
    expect(same.queryByText(/1년 전/)).not.toBeInTheDocument()
    expect(same.queryByRole('link', { name: /시뮬레이터/ })).not.toBeInTheDocument()

    const other = await row('파크리오')
    expect(other.getByText('내 집과 예상가가 같아요')).toBeInTheDocument()
    expect(other.getByText('1년 전과 차이가 같아요')).toBeInTheDocument()
    expect(other.queryByText('내 집과 같은 집이에요')).not.toBeInTheDocument()
    expect(other.getByRole('link', { name: /시뮬레이터/ })).toBeInTheDocument()
  })

  it('같은 단지의 다른 면적은 다른 집이다', async () => {
    open({ [TARGETS]: comparison(HOME, [target({ aptSeq: HOME.aptSeq, name: '헬리오시티', areaGroup: 60, gap: -30000, yearAgoGap: -50000, gapChange: 20000 })]) })
    const other = await row('헬리오시티')
    expect(other.getByText('내 집보다 −3억')).toBeInTheDocument()
    expect(other.getByText('1년 전 차이는 −5억이었어요')).toBeInTheDocument()
    expect(other.getByRole('link', { name: /시뮬레이터/ })).toBeInTheDocument()
  })

  it('예상가가 없으면 이유를 알리고, 가격을 직접 넣을 수 있게 시뮬레이터 버튼은 둔다', async () => {
    const noGap = { gap: null, yearAgoGap: null, gapChange: null }
    open({
      [TARGETS]: comparison({ ...HOME, estimate: null }, [
        target(noGap),
        target({ ...noGap, aptSeq: '11710-1', name: '잠실엘스', estimate: null }),
      ]),
    })
    expect((await row('파크리오')).getByText('내 집의 예상가가 없어 비교할 수 없어요')).toBeInTheDocument()
    const els = await row('잠실엘스')
    expect(els.getByText('최근 1년 거래가 없어요')).toBeInTheDocument()
    expect(els.getByRole('link', { name: /시뮬레이터/ })).toBeInTheDocument()
  })

  it('집계 중인 거래가 들어 있으면 내 집과 목표 집 모두 알린다', async () => {
    open({
      [TARGETS]: comparison({ ...HOME, estimate: estimate(245000, { provisional: true }) }, [
        target({ estimate: estimate(277000, { fewTrades: true, provisional: true }) }),
      ]),
    })
    expect((await row('파크리오')).getByText('예상가 27억 7,000만 · 거래 적음 · 집계 중인 거래 포함')).toBeInTheDocument()
    expect(main().getByText('예상가 24억 5,000만 · 집계 중인 거래 포함')).toBeInTheDocument()
  })
})

describe('목표 면적 고르기', () => {
  const unset = target({ areaGroup: null, estimate: null, gap: null, yearAgoGap: null, gapChange: null })

  it('누를 때 그 단지의 면적만 받고, 직접 고른 면적을 저장한다', async () => {
    let saved = unset
    const server = open({
      [TARGETS]: () => comparison(HOME, [saved, EUNMA]),
      [PARKRIO_DETAIL]: detail([60, 85]),
      [`PUT ${WATCH_PARKRIO}`]: () => {
        saved = target()
        return { status: 204 }
      },
    })
    await click((await row('파크리오')).getByRole('button', { name: '파크리오 면적 고르기' }))

    const select = await screen.findByRole('combobox', { name: '파크리오 목표 면적' })
    expect(select).toHaveDisplayValue('면적을 고르세요')
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled()
    expect(server.requests.filter((url) => url.pathname.startsWith('/api/complexes/'))).toHaveLength(1)

    await userEvent.selectOptions(select, '85')
    expect(server.callsTo('PUT', WATCH_PARKRIO)).toHaveLength(0)
    await click(screen.getByRole('button', { name: '저장' }))

    expect(await screen.findByText('내 집보다 +3억 2,000만')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('combobox', { name: '파크리오 목표 면적' })).not.toBeInTheDocument())
    const calls = server.callsTo('PUT', WATCH_PARKRIO)
    expect(calls).toHaveLength(1)
    expect(JSON.parse(calls[0].body)).toEqual({ areaGroup: 85 })
  })

  it('바꾸기는 저장된 면적에서 시작하고, 취소하면 저장하지 않는다', async () => {
    const server = open({ [TARGETS]: comparison(HOME, [target()]), [PARKRIO_DETAIL]: detail([60, 85]) })
    await click((await row('파크리오')).getByRole('button', { name: '파크리오 면적 바꾸기' }))
    const select = await screen.findByRole('combobox', { name: '파크리오 목표 면적' })
    expect(select).toHaveValue('85')
    await userEvent.selectOptions(select, '60')
    await click(screen.getByRole('button', { name: '취소' }))

    expect(select).not.toBeInTheDocument()
    expect(screen.getByText('내 집보다 +3억 2,000만')).toBeInTheDocument()
    expect(server.callsTo('PUT', WATCH_PARKRIO)).toHaveLength(0)
  })

  it('면적 목록을 받지 못하면 그 줄에만 알리고, 다시 시도할 수 있다', async () => {
    let fail = true
    open({
      [TARGETS]: comparison(HOME, [target(), EUNMA]),
      [PARKRIO_DETAIL]: () => (fail ? SERVER_ERROR : detail([60, 85])),
    })
    await click((await row('파크리오')).getByRole('button', { name: '파크리오 면적 바꾸기' }))

    expect(await (await row('파크리오')).findByRole('alert')).toHaveTextContent('면적 목록을 불러오지 못했어요')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByText('내 집보다 +3억 2,000만')).toBeInTheDocument()
    expect((await row('은마')).getByRole('button', { name: '은마 면적 고르기' })).toBeEnabled()

    fail = false
    await click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByRole('combobox', { name: '파크리오 목표 면적' })).toHaveValue('85')
  })

  it.each([
    [500, '면적을 저장하지 못했어요. 잠시 후 다시 시도해 주세요'],
    [404, '면적을 저장하지 못했어요. 다른 면적을 골라 주세요'],
    [409, '면적을 저장하지 못했어요. 관심단지는 최대 50개까지입니다'],
  ])('저장이 %i이면 그 줄에만 알리고 고른 면적을 남긴다', async (status, message) => {
    open({
      [TARGETS]: comparison(HOME, [target(), EUNMA]),
      [PARKRIO_DETAIL]: detail([60, 85]),
      [`PUT ${WATCH_PARKRIO}`]: { status, body: { status, detail: '관심단지는 최대 50개까지입니다' } },
    })
    await click((await row('파크리오')).getByRole('button', { name: '파크리오 면적 바꾸기' }))
    const select = await screen.findByRole('combobox', { name: '파크리오 목표 면적' })
    await userEvent.selectOptions(select, '60')
    await click(screen.getByRole('button', { name: '저장' }))

    expect(await (await row('파크리오')).findByRole('alert')).toHaveTextContent(message)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(select).toHaveValue('60')
    expect((await row('은마')).getByRole('button', { name: '은마 면적 고르기' })).toBeEnabled()

    await userEvent.selectOptions(select, '85')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('저장도 실패하고 목록을 다시 받는 것도 실패해도, 받아 둔 목록과 줄 안의 안내가 남는다', async () => {
    let down = false
    open({
      [TARGETS]: () => (down ? SERVER_ERROR : comparison(HOME, [target(), EUNMA])),
      [PARKRIO_DETAIL]: detail([60, 85]),
      [`PUT ${WATCH_PARKRIO}`]: SERVER_ERROR,
    })
    await click((await row('파크리오')).getByRole('button', { name: '파크리오 면적 바꾸기' }))
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '파크리오 목표 면적' }), '60')
    down = true
    await click(screen.getByRole('button', { name: '저장' }))

    expect(await (await row('파크리오')).findByText(/면적을 저장하지 못했어요/)).toBeInTheDocument()
    expect(await screen.findByText(/최신 내용을 불러오지 못했어요/)).toBeInTheDocument()
    expect(await rows()).toHaveLength(2)

    down = false
    await click(screen.getByRole('button', { name: '다시 시도' }))
    await waitFor(() => expect(screen.queryByText(/최신 내용을 불러오지 못했어요/)).not.toBeInTheDocument())
  })

  it('거래 기록이 없는 단지는 고를 면적이 없다고 알린다', async () => {
    open({ [TARGETS]: comparison(HOME, [unset]), [PARKRIO_DETAIL]: detail([]) })
    await click((await row('파크리오')).getByRole('button', { name: '파크리오 면적 고르기' }))
    expect(await screen.findByText('거래 기록이 없어 고를 수 있는 면적이 없어요.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled()
  })
})
