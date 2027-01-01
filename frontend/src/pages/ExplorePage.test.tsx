import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Schemas } from '../api/client'
import type { MapItem } from '../components/MapView'
import { mockApi, type MockResponse } from '../test/mockApi'
import { renderWithProviders } from '../test/render'
import { ExplorePage } from './ExplorePage'

// jsdom에서는 지도를 그리지 않는다. 받은 props를 기록하고 지도 클릭·마커 선택은 콜백을 직접 불러 흉내 낸다
const map = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }))
vi.mock('../components/MapView', () => ({
  MapView: (props: Record<string, unknown>) => {
    map.props = props
    // 실제로 누르는 것(pointerdown → click)이 중요한 테스트는 이 칸을 누른다
    return <div data-testid="map" onClick={() => mapProps().onCenterChange(37.52, 127.02)} />
  },
}))
const mapProps = () =>
  map.props as {
    area: { center: { lat: number; lng: number }; radius: number }
    items: MapItem[]
    onCenterChange: (lat: number, lng: number) => void
    onSelect: (aptSeq: string) => void
  }
// 화면은 지도를 lazy로 불러온다. 첫 테스트만 늦게 뜨지 않게 미리 불러 둔다
beforeAll(() => import('../components/MapView'))
beforeEach(() => {
  map.props = null
})

const NEARBY = '/api/complexes/nearby'
const HELIO = '/?lat=37.499077&lng=127.112296&r=1000'

const item = (aptSeq: string, name: string, distanceM: number): Schemas['NearbyComplex'] => ({
  aptSeq,
  name,
  sggName: '송파구',
  umdName: '가락동',
  buildYear: 2018,
  lat: 37.5,
  lng: 127.1,
  distanceM,
  recentTradeCount: 152,
})

function nearby(items: Schemas['NearbyComplex'][], totalCount = items.length, radius = 1000): MockResponse {
  return { body: { lat: 37.499077, lng: 127.112296, radius, totalCount, items } }
}

function renderPage(entries = ['/start', HELIO]) {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<ExplorePage />} />
      <Route path="/complexes/:aptSeq" element={<p>단지 상세</p>} />
      <Route path="/start" element={<p>시작</p>} />
    </Routes>,
    { entries },
  )
}

const REGIONS: Schemas['RegionItem'][] = [
  { sggCd: '11680', sidoName: '서울특별시', sggName: '강남구' },
  { sggCd: '11710', sidoName: '서울특별시', sggName: '송파구' },
]

function complex(overrides: Partial<Schemas['ComplexSearchItem']> = {}): Schemas['ComplexSearchItem'] {
  return {
    aptSeq: '11710-2884',
    name: '헬리오시티',
    sggCd: '11710',
    sggName: '송파구',
    umdName: '가락동',
    buildYear: 2018,
    lat: 37.499077,
    lng: 127.112296,
    recentTradeCount: 412,
    ...overrides,
  }
}

/** 검색어별 결과. 정해지지 않은 검색어는 0건 */
function setup(results: Record<string, Schemas['ComplexSearchItem'][]> = {}, complexes?: (url: URL) => MockResponse) {
  return mockApi({
    '/api/regions': { body: REGIONS },
    [NEARBY]: nearby([]),
    '/api/complexes': complexes ?? ((url) => ({ body: results[url.searchParams.get('q') ?? ''] ?? [] })),
  })
}

const SEARCH = '/api/complexes'
const searchBox = () => screen.getByRole('combobox', { name: '단지명 또는 동' })
const regionSelect = () => screen.getByRole('combobox', { name: '구' })
/** 현재 URL의 검색 파라미터 (디코딩된 값으로 비교하려고) */
const urlParams = () => new URLSearchParams(screen.getByTestId('location').textContent!.split('?')[1] ?? '')
const listbox = () => screen.queryByRole('listbox', { name: '검색 결과' })
const options = () => screen.findAllByRole('option', { name: /최근 12개월/ })
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const location = () => screen.getByTestId('location').textContent
const radiusButton = (name: string) => within(screen.getByRole('group', { name: '반경' })).getByRole('button', { name })

describe('ExplorePage 자동완성', () => {
  const NO_COORD = complex({ aptSeq: '11710-9', name: '좌표 없는 단지', umdName: null, buildYear: null, lat: null, lng: null })
  const TWO = [complex(), complex({ aptSeq: '11710-3', name: '헬리오 2차', lat: 37.51, lng: 127.11 })]
  const VIEW = '/?sggCd=11710&lat=37.51&lng=127.01&r=2000'

  it.each(['롯', 'ㄹ', '롯ㄷ', ' 롯 '])('2글자가 안 되면(%s) 요청하지 않고 목록도 띄우지 않는다', async (text) => {
    const server = setup()
    renderPage(['/'])

    await userEvent.type(searchBox(), text)
    await wait(400)

    expect(server.to(SEARCH)).toHaveLength(0)
    expect(listbox()).not.toBeInTheDocument()
    expect(screen.queryByText('검색 결과가 없어요')).not.toBeInTheDocument()
    expect(searchBox()).toHaveAttribute('aria-expanded', 'false')
  })

  it('이어 쳐도 멈춘 뒤 한 번만 요청하고, 고르기 전에는 주소와 지도가 그대로다', async () => {
    const server = setup({ 헬리오: TWO })
    renderPage([VIEW])
    await screen.findByText('반경 안에 단지가 없어요')
    const { area, items } = mapProps()

    await userEvent.type(searchBox(), '헬리오')

    expect(await options()).toHaveLength(2)
    expect(searchBox()).toHaveAttribute('aria-expanded', 'true')
    expect(searchBox()).toHaveAttribute('aria-controls', listbox()!.id)
    expect(server.to(SEARCH)).toHaveLength(1)
    expect(Object.fromEntries(server.to(SEARCH)[0].searchParams)).toEqual({ q: '헬리오', sggCd: '11710', limit: '20' })
    expect(location()).toBe(VIEW)
    expect(mapProps().area).toEqual(area)
    expect(mapProps().items).toBe(items)
    expect(server.to(NEARBY)).toHaveLength(1)
  })

  it('한 줄에 구·동·준공 연도·최근 12개월 거래 수를 보여준다', async () => {
    setup({ 헬리오: [complex(), NO_COORD] })
    renderPage(['/?q=헬리오'])

    const [first, second] = await options()
    expect(within(first).getByText('송파구 가락동 · 2018년 준공')).toBeInTheDocument()
    expect(within(first).getByText('412건')).toBeInTheDocument()
    expect(within(second).getByText('송파구')).toBeInTheDocument()
  })

  it('끝 글자를 조합하는 중에 멈추면 자모를 뗀 검색어의 결과를 그대로 쓴다', async () => {
    const server = setup({ 롯데: [complex({ name: '롯데캐슬' })] })
    renderPage(['/'])

    await userEvent.type(searchBox(), '롯데')
    expect(await screen.findByText('롯데캐슬')).toBeInTheDocument()
    await userEvent.type(searchBox(), 'ㅋ')
    await wait(400)

    expect(server.to(SEARCH).map((url) => url.searchParams.get('q'))).toEqual(['롯데'])
    expect(screen.getByText('롯데캐슬')).toBeInTheDocument()
  })

  it('단지를 고르면 그 단지 중심으로 옮기고(push) 목록을 닫는다. 반경과 구는 그대로다', async () => {
    setup({ 헬리오: TWO })
    renderPage([VIEW])
    await userEvent.type(searchBox(), '헬리오')

    await userEvent.click((await options())[0])

    expect(Object.fromEntries(urlParams())).toEqual({ sggCd: '11710', lat: '37.499077', lng: '127.112296', r: '2000' })
    expect(mapProps().area).toEqual({ center: { lat: 37.499077, lng: 127.112296 }, radius: 2000 })
    expect(listbox()).not.toBeInTheDocument()
    expect(searchBox()).toHaveValue('')
    await wait(400)
    expect(listbox()).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('history-back'))
    expect(location()).toBe(VIEW)
  })

  it('좌표가 없는 단지를 고르면 단지 상세로 간다', async () => {
    setup({ 헬리오: [NO_COORD] })
    renderPage(['/'])
    await userEvent.type(searchBox(), '헬리오')

    await userEvent.click((await options())[0])

    expect(await screen.findByText('단지 상세')).toBeInTheDocument()
    expect(location()).toBe('/complexes/11710-9')
  })

  it('↑↓로 옮기고(끝에서 반대쪽으로 돈다) Enter로 고른다', async () => {
    setup({ 헬리오: TWO })
    renderPage(['/'])
    await userEvent.type(searchBox(), '헬리오')
    const [first, second] = await options()
    const active = () => searchBox().getAttribute('aria-activedescendant')
    expect(active()).toBeNull()

    await userEvent.keyboard('{ArrowDown}')
    expect(active()).toBe(first.id)
    expect(first).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowDown}')
    expect(active()).toBe(second.id)
    expect(first).toHaveAttribute('aria-selected', 'false')
    await userEvent.keyboard('{ArrowDown}')
    expect(active()).toBe(first.id)
    await userEvent.keyboard('{ArrowUp}')
    expect(active()).toBe(second.id)
    expect(searchBox()).toHaveFocus()

    await userEvent.keyboard('{Enter}')
    expect(location()).toBe('/?lat=37.51&lng=127.11&r=1000')
  })

  it('고른 줄이 없을 때 ↑는 마지막 줄로 가고, Enter는 아무것도 하지 않는다', async () => {
    setup({ 헬리오: TWO })
    renderPage(['/'])
    await userEvent.type(searchBox(), '헬리오')
    const [, second] = await options()

    await userEvent.keyboard('{Enter}')
    expect(location()).toBe('/')
    expect(listbox()).toBeInTheDocument()
    await userEvent.keyboard('{ArrowUp}')
    expect(searchBox()).toHaveAttribute('aria-activedescendant', second.id)
  })

  it('한글 조합 중의 Enter와 화살표는 무시한다', async () => {
    setup({ 헬리오: TWO })
    renderPage(['/'])
    await userEvent.type(searchBox(), '헬리오')
    const [first] = await options()
    await userEvent.keyboard('{ArrowDown}')

    fireEvent.keyDown(searchBox(), { key: 'ArrowDown', isComposing: true })
    expect(searchBox()).toHaveAttribute('aria-activedescendant', first.id)
    fireEvent.keyDown(searchBox(), { key: 'Enter', isComposing: true })
    fireEvent.keyDown(searchBox(), { key: 'Enter', keyCode: 229 })
    expect(location()).toBe('/')
  })

  it('Esc로 닫으면 글자는 남고, ↓로 다시 연다', async () => {
    const server = setup({ 헬리오: TWO })
    renderPage(['/'])
    await userEvent.type(searchBox(), '헬리오')
    await options()

    await userEvent.keyboard('{Escape}')
    expect(listbox()).not.toBeInTheDocument()
    expect(searchBox()).toHaveValue('헬리오')
    await userEvent.keyboard('{ArrowDown}')
    expect(listbox()).toBeInTheDocument()
    expect(server.to(SEARCH)).toHaveLength(1)
  })

  it('바깥을 누르거나 Tab으로 나가면 닫는다', async () => {
    setup({ 헬리오: TWO })
    renderPage(['/'])
    await waitFor(() => expect(regionSelect()).toBeEnabled())
    await userEvent.type(searchBox(), '헬리오')
    await options()

    await userEvent.click(screen.getByRole('heading', { name: '주변 단지' }))
    expect(listbox()).not.toBeInTheDocument()

    await userEvent.click(searchBox())
    expect(listbox()).toBeInTheDocument()
    await userEvent.tab()
    expect(listbox()).not.toBeInTheDocument()
  })

  it('목록이 열린 채 지도를 누르면 목록만 닫고, 다시 눌러야 중심을 옮긴다', async () => {
    setup({ 헬리오: TWO })
    renderPage(['/'])
    await userEvent.type(searchBox(), '헬리오')
    await options()

    await userEvent.click(await screen.findByTestId('map'))
    expect(listbox()).not.toBeInTheDocument()
    expect(location()).toBe('/')
    expect(searchBox()).toHaveValue('헬리오')

    await userEvent.click(screen.getByTestId('map'))
    expect(location()).toBe('/?lat=37.52&lng=127.02&r=1000')
    expect(searchBox()).toHaveValue('')
  })

  it('목록이 뜨기 전에 지도를 누르면 치던 글자를 버리고 중심을 옮긴다', async () => {
    const server = setup({ 헬리오: TWO })
    renderPage(['/'])
    await screen.findByText('반경 안에 단지가 없어요')

    fireEvent.change(searchBox(), { target: { value: '헬리오' } })
    await userEvent.click(screen.getByTestId('map'))

    expect(searchBox()).toHaveValue('')
    await wait(400)
    expect(location()).toBe('/?lat=37.52&lng=127.02&r=1000')
    expect(server.to(SEARCH)).toHaveLength(0)
  })

  it('새 결과를 기다리는 동안 이전 목록은 흐리고 고를 수 없다', async () => {
    let resolveSecond: (response: MockResponse) => void = () => {}
    setup({}, (url) =>
      url.searchParams.get('q') === '헬리오'
        ? { body: TWO }
        : (new Promise<MockResponse>((resolve) => (resolveSecond = resolve)) as unknown as MockResponse),
    )
    renderPage(['/'])
    await userEvent.type(searchBox(), '헬리오')
    await options()

    await userEvent.type(searchBox(), '시티')
    expect(listbox()).toHaveAttribute('aria-busy', 'true')
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await userEvent.click((await options())[0])
    expect(location()).toBe('/')

    await wait(400)
    act(() => resolveSecond({ body: [complex()] }))
    await waitFor(() => expect(listbox()).toHaveAttribute('aria-busy', 'false'))
    expect(await options()).toHaveLength(1)
  })

  it('결과가 없으면 알려 주고, 구로 좁혀 찾았으면 그것도 알린다', async () => {
    setup()
    const { unmount } = renderPage(['/'])
    await userEvent.type(searchBox(), '없는단지')
    expect(await screen.findByText('검색 결과가 없어요')).toBeInTheDocument()
    expect(screen.queryByText(/안에서만 찾았어요/)).not.toBeInTheDocument()
    unmount()

    renderPage(['/?q=없는단지&sggCd=11710'])
    expect(await screen.findByText('검색 결과가 없어요')).toBeInTheDocument()
    expect(await screen.findByText('송파구 안에서만 찾았어요')).toBeInTheDocument()
  })

  it.each([
    [20, true],
    [19, false],
  ])('결과가 %i건이면 검색어를 좁히라는 안내 표시: %s', async (count, shown) => {
    setup({ 래미안: Array.from({ length: count }, (_, i) => complex({ aptSeq: `A-${i}`, name: `래미안 ${i}` })) })
    renderPage(['/?q=래미안'])

    expect(await options()).toHaveLength(count)
    expect(screen.queryByText(/검색어를 더 구체적으로/) !== null).toBe(shown)
  })

  it('서버 오류면 다시 시도할 수 있고, 4xx면 버튼이 없다', async () => {
    let calls = 0
    setup({}, () => (++calls <= 2 ? { status: 500, body: { status: 500 } } : { body: TWO }))
    const { unmount } = renderPage(['/?q=헬리오'])
    expect(await screen.findByText('검색하지 못했어요')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await options()).toHaveLength(2)
    unmount()

    setup({}, () => ({ status: 400, body: { status: 400 } }))
    renderPage(['/?q=헬리오'])
    expect(await screen.findByText('검색하지 못했어요')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
  })

  it('구 목록을 못 불러와도 검색은 된다', async () => {
    mockApi({ '/api/regions': { status: 500, body: {} }, [NEARBY]: nearby([]), [SEARCH]: { body: TWO } })
    renderPage(['/?q=헬리오'])

    expect(await options()).toHaveLength(2)
    expect(await screen.findByRole('option', { name: '구 목록을 못 불러옴' })).toBeInTheDocument()
    expect(regionSelect()).toBeDisabled()
  })
})

describe('ExplorePage 옛 검색 링크(?q=)', () => {
  it('검색어를 넣고 목록을 펼친 상태로 연다. 지도는 구 중심이고 주소는 그대로다', async () => {
    const server = setup({ 헬리오: [complex()] })
    renderPage(['/?q=헬리오&sggCd=11710'])

    expect(searchBox()).toHaveValue('헬리오')
    expect(await options()).toHaveLength(1)
    expect(server.to(SEARCH)[0].searchParams.get('sggCd')).toBe('11710')
    await waitFor(() => expect(mapProps().area.center).toEqual({ lat: 37.502294, lng: 127.123235 }))
    expect(location()).toBe('/?q=헬리오&sggCd=11710')
  })

  it('1글자면 검색창만 채운다', async () => {
    const server = setup()
    renderPage(['/?q=롯'])

    expect(searchBox()).toHaveValue('롯')
    await wait(400)
    expect(listbox()).not.toBeInTheDocument()
    expect(server.to(SEARCH)).toHaveLength(0)
  })

  it('고르면 주소에서 q를 지우고, 뒤로 가면 다시 펼친다', async () => {
    setup({ 헬리오: [complex()] })
    renderPage(['/?q=헬리오'])

    await userEvent.click((await options())[0])
    expect(location()).toBe('/?lat=37.499077&lng=127.112296&r=1000')
    expect(searchBox()).toHaveValue('')

    await userEvent.click(screen.getByTestId('history-back'))
    expect(searchBox()).toHaveValue('헬리오')
    expect(await options()).toHaveLength(1)
  })

  it('반경을 바꿔도 검색어는 남는다', async () => {
    setup({ 헬리오: [complex()] })
    renderPage(['/?q=헬리오'])
    await options()

    await userEvent.click(radiusButton('2km'))

    expect(urlParams().get('q')).toBe('헬리오')
    expect(searchBox()).toHaveValue('헬리오')
  })

  it('바깥에서 검색어가 지워지면(헤더의 Dream APT) 입력창도 비운다', async () => {
    setup({ 헬리오: [complex()] })
    renderWithProviders(
      <>
        <Link to="/">처음으로</Link>
        <ExplorePage />
      </>,
      { route: '/?q=헬리오' },
    )
    await options()

    await userEvent.click(screen.getByRole('link', { name: '처음으로' }))

    expect(searchBox()).toHaveValue('')
    expect(listbox()).not.toBeInTheDocument()
    await wait(400)
    expect(location()).toBe('/')
  })
})

describe('ExplorePage 주변', () => {
  it('주소에 아무것도 없으면 기본 중심(서울시청)·1km로 한 번만 요청하고, 주소는 고치지 않는다', async () => {
    const server = mockApi({ [NEARBY]: nearby([]) })
    renderPage(['/start', '/'])

    expect(await screen.findByText('반경 안에 단지가 없어요')).toBeInTheDocument()
    expect(location()).toBe('/')
    expect(server.to(NEARBY)).toHaveLength(1)
    expect(Object.fromEntries(server.to(NEARBY)[0].searchParams)).toEqual({
      lat: '37.5665',
      lng: '126.978',
      radius: '1000',
      limit: '300',
    })
  })

  it('제목 밑에 지도 클릭 안내를 보여주고, 지도 아래 옛 안내 문구는 없다', async () => {
    setup()
    const { unmount } = renderPage(['/'])

    expect(screen.getByText('지도를 클릭하면 그 위치를 중심으로 주변 단지를 찾아요')).toBeInTheDocument()
    expect(await screen.findByText('반경 안에 단지가 없어요')).toBeInTheDocument()
    expect(screen.queryByText(/지도를 누르면|주출입구|검색하세요/)).not.toBeInTheDocument()
    unmount()

    renderPage(['/?sggCd=11710'])
    expect(await screen.findByRole('link', { name: '송파구 거래량 보기 →' })).toBeInTheDocument()
    expect(screen.queryByText(/찾을 단지 이름/)).not.toBeInTheDocument()
  })

  it('가까운 순 목록을 거리·위치·최근 거래 수와 함께 보여주고 단지 상세로 링크한다', async () => {
    mockApi({ [NEARBY]: nearby([item('11710-8865', '헬리오시티', 0), item('11710-37', '가락삼익', 1250)]) })
    renderPage()

    const list = await screen.findByRole('region', { name: '주변 단지 목록' })
    expect(within(list).getByText('반경 1km 안 2개')).toBeInTheDocument()
    const links = within(list).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/complexes/11710-8865', '/complexes/11710-37'])
    expect(links[1]).toHaveTextContent('가락삼익')
    expect(links[1]).toHaveTextContent('1.3km · 송파구 가락동 · 2018년 준공')
    expect(links[1]).toHaveTextContent('152건')
    expect(within(list).getByText(/일괄 거래.*를 뺀 수/)).toBeInTheDocument()
    expect(document.title).toBe('주변 단지 · Dream APT')
  })

  it('반경 안 단지가 limit보다 많으면 잘렸다고 알린다', async () => {
    mockApi({ [NEARBY]: nearby([item('11500-102', '단지', 0), item('11500-1', '단지2', 10)], 974, 3000) })
    renderPage(['/?lat=37.534414&lng=126.858147&r=3000'])

    expect(await screen.findByText('반경 3km 안 974개 중 가까운 2개만 보여요 (최대 300개)')).toBeInTheDocument()
  })

  it('지도에 중심·반경·단지를 넘긴다', async () => {
    mockApi({ [NEARBY]: nearby([item('11710-8865', '헬리오시티', 0)]) })
    renderPage()

    await screen.findByRole('region', { name: '주변 단지 목록' })
    expect(mapProps().area.center).toMatchObject({ lat: 37.499077, lng: 127.112296 })
    expect(mapProps().area.radius).toBe(1000)
    expect(mapProps().items).toMatchObject([{ aptSeq: '11710-8865', lat: 37.5, lng: 127.1, tooltip: '헬리오시티 · 0m' }])
  })

  it('반경을 바꾸면 URL을 replace하고 그 반경으로 다시 요청한다', async () => {
    const server = mockApi({ [NEARBY]: (url) => nearby([], 0, Number(url.searchParams.get('radius'))) })
    renderPage()
    await screen.findByText('반경 안에 단지가 없어요')
    expect(radiusButton('1km')).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(radiusButton('2km'))

    expect(location()).toBe('/?lat=37.499077&lng=127.112296&r=2000')
    expect(radiusButton('2km')).toHaveAttribute('aria-pressed', 'true')
    await vi.waitFor(() => expect(server.to(NEARBY)).toHaveLength(2))
    expect(server.to(NEARBY)[1].searchParams.get('radius')).toBe('2000')
    await userEvent.click(screen.getByTestId('history-back'))
    expect(location()).toBe('/start')
  })

  it('지도를 누르면 그 위치를 중심으로 URL을 replace하고 다시 요청한다', async () => {
    const server = mockApi({ [NEARBY]: nearby([]) })
    renderPage()
    await screen.findByText('반경 안에 단지가 없어요')

    act(() => mapProps().onCenterChange(37.51234567, 127.0012344))

    expect(location()).toBe('/?lat=37.512346&lng=127.001234&r=1000')
    await vi.waitFor(() => expect(server.to(NEARBY)).toHaveLength(2))
    expect(server.to(NEARBY)[1].searchParams.get('lat')).toBe('37.512346')
    await userEvent.click(screen.getByTestId('history-back'))
    expect(location()).toBe('/start')
  })

  it('서비스 범위 밖(멀리 축소한 뒤 바다 등)을 누르면 무시한다', async () => {
    const server = mockApi({ [NEARBY]: nearby([]) })
    renderPage()
    await screen.findByText('반경 안에 단지가 없어요')

    // URL에 쓰면 기본 중심(서울시청)으로 보정돼 엉뚱한 곳으로 튄다
    act(() => mapProps().onCenterChange(30.0, 125.0))
    act(() => mapProps().onCenterChange(37.5, 140.0))

    expect(location()).toBe(HELIO)
    expect(server.to(NEARBY)).toHaveLength(1)
  })

  it('마커를 고르면 라우터로 단지 상세에 간다 (push)', async () => {
    mockApi({ [NEARBY]: nearby([item('11710-8865', '헬리오시티', 0)]) })
    renderPage()
    await screen.findByRole('region', { name: '주변 단지 목록' })

    act(() => mapProps().onSelect('11710-8865'))

    expect(await screen.findByText('단지 상세')).toBeInTheDocument()
    expect(location()).toBe('/complexes/11710-8865')
    await userEvent.click(screen.getByTestId('history-back'))
    expect(location()).toBe(HELIO)
  })

  it('중심을 바꾸는 동안 이전 목록을 흐리게 남긴다', async () => {
    let resolveSecond: (response: MockResponse) => void = () => {}
    let calls = 0
    mockApi({
      [NEARBY]: () => {
        calls += 1
        return calls === 1
          ? nearby([item('11710-8865', '헬리오시티', 0)])
          : new Promise<MockResponse>((resolve) => (resolveSecond = resolve))
      },
    })
    renderPage()
    await screen.findByRole('region', { name: '주변 단지 목록' })

    act(() => mapProps().onCenterChange(37.51, 127.0))

    await vi.waitFor(() => expect(calls).toBe(2))
    const list = screen.getByRole('region', { name: '주변 단지 목록' })
    expect(within(list).getByText('헬리오시티')).toBeInTheDocument()
    expect(list).toHaveClass('opacity-50')
    act(() => resolveSecond(nearby([])))
    expect(await screen.findByText('반경 안에 단지가 없어요')).toBeInTheDocument()
  })

  it('서버 오류면 다시 시도할 수 있고, 4xx면 버튼 없이 안내한다', async () => {
    mockApi({ [NEARBY]: { status: 500, body: { status: 500 } } })
    const { unmount } = renderPage()
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeInTheDocument()
    unmount()

    mockApi({ [NEARBY]: { status: 400, body: { status: 400 } } })
    renderPage()
    expect(await screen.findByText('요청을 처리할 수 없어요')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
  })
})

describe('ExplorePage 구 선택', () => {
  const GANGSEO = { lat: 37.549236, lng: 126.843129 }

  function setupRegions() {
    return mockApi({
      // API처럼 구 코드순
      '/api/regions': {
        body: [
          ['11110', '종로구'],
          ['11500', '강서구'],
          ['11680', '강남구'],
          ['11710', '송파구'],
        ].map(([sggCd, sggName]) => ({ sggCd, sidoName: '서울특별시', sggName })),
      },
      [NEARBY]: nearby([]),
      '/api/complexes': { body: [] },
    })
  }

  it('서울시는 고칠 수 없는 칸이고, 구는 가나다순이다', async () => {
    setupRegions()
    renderPage(['/'])
    await waitFor(() => expect(regionSelect()).toBeEnabled())

    expect(within(regionSelect()).getAllByRole('option').map((option) => option.textContent)).toEqual([
      '전체 구',
      '강남구',
      '강서구',
      '송파구',
      '종로구',
    ])
    expect(screen.getByText('서울시').tagName).toBe('SPAN')
  })

  it('구만 있는 주소(구 거래량 화면의 링크)는 그 구 중심을 보여주고, 주소는 고치지 않는다', async () => {
    const server = setupRegions()
    renderPage(['/?sggCd=11500'])

    await screen.findByText('반경 안에 단지가 없어요')
    expect(mapProps().area).toEqual({ center: GANGSEO, radius: 1000 })
    expect(server.to(NEARBY)).toHaveLength(1)
    expect(server.to(NEARBY)[0].searchParams.get('lat')).toBe('37.549236')
    expect(location()).toBe('/?sggCd=11500')
  })

  it('주소에 위경도가 있으면 구 중심보다 먼저다', async () => {
    setupRegions()
    renderPage(['/?sggCd=11500&lat=37.51&lng=127.01&r=2000'])

    await screen.findByText('반경 안에 단지가 없어요')
    expect(mapProps().area).toEqual({ center: { lat: 37.51, lng: 127.01 }, radius: 2000 })
  })

  it('구를 바꾸면 보던 반경 그대로 그 구 중심으로 옮긴다 (replace)', async () => {
    setupRegions()
    renderPage(['/start', '/?lat=37.51&lng=127.01&r=2000'])
    await waitFor(() => expect(regionSelect()).toBeEnabled())

    await userEvent.selectOptions(regionSelect(), '강서구')

    expect(Object.fromEntries(urlParams())).toEqual({ sggCd: '11500', lat: '37.549236', lng: '126.843129', r: '2000' })
    await waitFor(() => expect(mapProps().area).toEqual({ center: GANGSEO, radius: 2000 }))
    await userEvent.click(screen.getByTestId('history-back'))
    expect(location()).toBe('/start')
  })

  it('전체 구로 돌리면 sggCd만 지우고 지도는 그대로 둔다', async () => {
    setupRegions()
    renderPage(['/?sggCd=11500&lat=37.51&lng=127.01&r=2000'])
    await waitFor(() => expect(regionSelect()).toBeEnabled())

    await userEvent.selectOptions(regionSelect(), '전체 구')

    expect(location()).toBe('/?lat=37.51&lng=127.01&r=2000')
  })

  it('위경도 없이 구 중심을 보다가 전체 구로 돌려도 서울시청으로 튀지 않는다', async () => {
    const server = setupRegions()
    renderPage(['/?sggCd=11500'])
    await waitFor(() => expect(regionSelect()).toBeEnabled())

    await userEvent.selectOptions(regionSelect(), '전체 구')

    expect(location()).toBe('/?lat=37.549236&lng=126.843129&r=1000')
    expect(mapProps().area).toEqual({ center: GANGSEO, radius: 1000 })
    expect(server.to(NEARBY)).toHaveLength(1)
  })
})
