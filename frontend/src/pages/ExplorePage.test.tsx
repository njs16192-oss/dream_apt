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
    return <div data-testid="map" />
  },
}))
const mapProps = () =>
  map.props as {
    area?: { center: { lat: number; lng: number }; radius: number }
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
const searchBox = () => screen.getByRole('searchbox', { name: '단지명 또는 동' })
const regionSelect = () => screen.getByRole('combobox', { name: '구' })
/** 현재 URL의 검색 파라미터 (디코딩된 값으로 비교하려고) */
const urlParams = () => new URLSearchParams(screen.getByTestId('location').textContent!.split('?')[1] ?? '')
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const location = () => screen.getByTestId('location').textContent
const radiusButton = (name: string) => within(screen.getByRole('group', { name: '반경' })).getByRole('button', { name })

describe('ExplorePage 검색', () => {
  it('입력 전에는 주변 단지를 보여주고 검색 요청을 하지 않는다', async () => {
    const server = setup()
    renderWithProviders(<ExplorePage />)

    await wait(400)
    expect(server.to(SEARCH)).toHaveLength(0)
  })

  it('여러 글자를 이어 쳐도 debounce가 끝난 뒤 한 번만 요청한다', async () => {
    const server = setup({ 헬리오: [complex()] })
    renderWithProviders(<ExplorePage />)

    await userEvent.type(searchBox(), '헬리오')

    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
    expect(server.to(SEARCH)).toHaveLength(1)
    expect(server.to(SEARCH)[0].searchParams.get('q')).toBe('헬리오')
    expect(server.to(SEARCH)[0].searchParams.get('limit')).toBe('20')
    expect(urlParams().get('q')).toBe('헬리오')
  })

  it('결과 카드에 구·동·준공연도·최근 12개월 거래 수와 상세 링크를 보여준다', async () => {
    setup({ 헬리오: [complex(), complex({ aptSeq: '11710-9', name: '헬리오 2차', umdName: null, buildYear: null, recentTradeCount: 0 })] })
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오' })

    const first = (await screen.findByText('헬리오시티')).closest('a')!
    expect(first).toHaveAttribute('href', '/complexes/11710-2884')
    expect(within(first).getByText('송파구 가락동 · 2018년 준공')).toBeInTheDocument()
    expect(within(first).getByText('412건')).toBeInTheDocument()

    const second = screen.getByText('헬리오 2차').closest('a')!
    expect(within(second).getByText('송파구')).toBeInTheDocument()
    expect(within(second).queryByText(/준공/)).not.toBeInTheDocument()
  })

  it('자모만 입력한 상태(한글 조합 중)로 멈추면 요청하지 않는다', async () => {
    const server = setup()
    renderWithProviders(<ExplorePage />)

    await userEvent.type(searchBox(), 'ㄹ')
    await wait(400)

    expect(server.to(SEARCH)).toHaveLength(0)
    expect(screen.queryByText(/검색 결과가 없어요/)).not.toBeInTheDocument()
  })

  it('끝 글자를 조합하는 중에 멈추면 자모를 뗀 검색어로 요청하고, 같은 캐시를 쓴다', async () => {
    const server = setup({ 롯: [complex({ name: '롯데캐슬' })] })
    renderWithProviders(<ExplorePage />)

    await userEvent.type(searchBox(), '롯')
    expect(await screen.findByText('롯데캐슬')).toBeInTheDocument()
    await userEvent.type(searchBox(), 'ㄷ')
    await wait(400)

    expect(server.to(SEARCH).map((url) => url.searchParams.get('q'))).toEqual(['롯'])
    expect(screen.getByText('롯데캐슬')).toBeInTheDocument()
    expect(screen.queryByText(/검색 결과가 없어요/)).not.toBeInTheDocument()
  })

  it('URL로 들어오면 입력값과 구 선택을 복원하고 바로 검색한다', async () => {
    const server = setup({ 헬리오: [complex()] })
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오&sggCd=11710' })

    expect(searchBox()).toHaveValue('헬리오')
    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
    await waitFor(() => expect(regionSelect()).toHaveValue('11710'))
    expect(server.to(SEARCH)).toHaveLength(1)
    expect(server.to(SEARCH)[0].searchParams.get('sggCd')).toBe('11710')
  })

  it('뒤로 가기로 URL이 바뀌면 입력값도 URL 값으로 바뀐다', async () => {
    const server = setup({ 롯데: [complex({ aptSeq: 'L', name: '롯데캐슬' })], 헬리오: [complex()] })
    renderWithProviders(<ExplorePage />, { entries: ['/?q=롯데', '/?q=헬리오'] })

    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('history-back'))

    await waitFor(() => expect(searchBox()).toHaveValue('롯데'))
    expect(await screen.findByText('롯데캐슬')).toBeInTheDocument()
    await wait(400)
    // 입력값이 바뀐 뒤 debounce가 끝나도 URL을 다시 쓰지 않는다 (루프 없음)
    expect(urlParams().get('q')).toBe('롯데')
    expect(server.to(SEARCH).map((url) => url.searchParams.get('q'))).toEqual(['헬리오', '롯데'])
  })

  it('바깥에서 검색어가 지워지면(헤더의 Dream APT 등) 이전 검색어가 되살아나지 않는다', async () => {
    setup({ 헬리오: [complex()] })
    renderWithProviders(
      <>
        <Link to="/">처음으로</Link>
        <ExplorePage />
      </>,
      { route: '/?q=헬리오' },
    )
    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: '처음으로' }))

    // 누른 직후: 예전에는 지난 입력값이 URL에 다시 쓰였다가 300ms 뒤에야 지워졌다
    expect(urlParams().has('q')).toBe(false)
    expect(searchBox()).toHaveValue('')
    await wait(400)
    expect(urlParams().has('q')).toBe(false)
  })

  it('검색어 없는 주소에서 뒤로 가면 돌아온 검색어를 지우지 않는다', async () => {
    setup({ 롯데: [complex({ name: '롯데캐슬' })] })
    renderWithProviders(<ExplorePage />, { entries: ['/?q=롯데', '/'] })

    fireEvent.click(screen.getByTestId('history-back'))

    expect(urlParams().get('q')).toBe('롯데')
    expect(searchBox()).toHaveValue('롯데')
    expect(await screen.findByText('롯데캐슬')).toBeInTheDocument()
    await wait(400)
    expect(urlParams().get('q')).toBe('롯데')
  })

  it('입력을 지우면 기다리지 않고 바로 URL에서 검색어를 뺀다', async () => {
    setup({ 헬리오: [complex()] })
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오&sggCd=11710' })
    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()

    fireEvent.change(searchBox(), { target: { value: '' } })

    expect(urlParams().has('q')).toBe(false)
    expect(urlParams().get('sggCd')).toBe('11710')
  })

  it('이 화면이 URL에 쓴 값은 입력창으로 되돌리지 않는다 (입력 → URL → 입력 루프 없음)', async () => {
    setup({ 래미안: [complex({ name: '래미안' })], '래미안 대치': [complex({ name: '래미안 대치팰리스' })] })
    renderWithProviders(<ExplorePage />)

    // URL에는 trim한 "래미안"이 쓰인다. 그 값을 입력창에 되돌리면 사용자가 친 공백이 사라진다
    await userEvent.type(searchBox(), '래미안 ')
    await waitFor(() => expect(urlParams().get('q')).toBe('래미안'))
    await wait(100)
    expect(searchBox()).toHaveValue('래미안 ')

    await userEvent.type(searchBox(), '대치')
    await waitFor(() => expect(urlParams().get('q')).toBe('래미안 대치'))
    expect(searchBox()).toHaveValue('래미안 대치')
  })

  it('URL 반영 뒤 이어 친 글자도 유지된다', async () => {
    setup({ 헬리오: [complex()], 헬리오시티: [complex()] })
    renderWithProviders(<ExplorePage />)

    await userEvent.type(searchBox(), '헬리오')
    await waitFor(() => expect(urlParams().get('q')).toBe('헬리오'))
    await userEvent.type(searchBox(), '시티')

    expect(searchBox()).toHaveValue('헬리오시티')
    await waitFor(() => expect(urlParams().get('q')).toBe('헬리오시티'))
    expect(searchBox()).toHaveValue('헬리오시티')
  })

  it('입력을 지우면 이전 결과를 바로 없앤다', async () => {
    setup({ 헬리오: [complex()] })
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오' })
    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()

    await userEvent.clear(searchBox())

    expect(screen.queryByText('헬리오시티')).not.toBeInTheDocument()
  })

  it('앞뒤 공백만 다른 검색어는 같은 캐시를 써서 다시 요청하지 않는다', async () => {
    const server = setup({ 헬리오: [complex()] })
    renderWithProviders(<ExplorePage />)

    await userEvent.type(searchBox(), '헬리오')
    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
    await userEvent.type(searchBox(), ' ')
    await wait(400)

    expect(server.to(SEARCH)).toHaveLength(1)
    expect(screen.getByText('헬리오시티')).toBeInTheDocument()
  })

  it('구를 고르면 요청에 sggCd가 붙고 구 거래량 링크가 나온다', async () => {
    const server = setup({ 헬리오: [complex()] })
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오' })
    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
    await waitFor(() => expect(regionSelect()).toBeEnabled())

    await userEvent.selectOptions(regionSelect(), '송파구')

    expect(screen.getByRole('link', { name: '송파구 거래량 보기 →' })).toHaveAttribute('href', '/regions/11710')
    await waitFor(() => expect(server.to(SEARCH)).toHaveLength(2))
    expect(server.to(SEARCH)[1].searchParams.get('sggCd')).toBe('11710')
    expect(urlParams().get('sggCd')).toBe('11710')
  })

  it('구 목록을 못 불러와도 구 선택만 막히고 검색은 된다', async () => {
    mockApi({
      '/api/regions': { status: 500, body: {} },
      '/api/complexes': { body: [complex()] },
    })
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오' })

    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('option', { name: '구 목록을 못 불러옴' })).toBeInTheDocument())
    expect(regionSelect()).toBeDisabled()
  })

  it.each([
    [20, true],
    [19, false],
  ])('결과가 %i건이면 검색어를 좁히라는 안내 표시: %s', async (count, shown) => {
    const items = Array.from({ length: count }, (_, i) => complex({ aptSeq: `A-${i}`, name: `래미안 ${i}` }))
    setup({ 래미안: items })
    renderWithProviders(<ExplorePage />, { route: '/?q=래미안' })

    expect(await screen.findByText('래미안 0')).toBeInTheDocument()
    expect(screen.queryByText(/검색어를 더 구체적으로/) !== null).toBe(shown)
  })

  it('결과가 0건이면 빈 상태, 구 필터 중이면 필터를 풀라고 안내한다', async () => {
    setup()
    renderWithProviders(<ExplorePage />, { route: '/?q=없는단지&sggCd=11710' })

    expect(await screen.findByText("'없는단지' 검색 결과가 없어요")).toBeInTheDocument()
    expect(await screen.findByText(/구 필터를 풀어 보세요/)).toBeInTheDocument()
  })

  it('구 필터 없이 0건이면 단지명 일부나 법정동 이름으로 찾으라고 안내한다', async () => {
    setup()
    renderWithProviders(<ExplorePage />, { route: '/?q=역삼1동' })

    expect(await screen.findByText("'역삼1동' 검색 결과가 없어요")).toBeInTheDocument()
    expect(screen.getByText(/법정동 이름\(예: 가락동\)/)).toBeInTheDocument()
  })

  it('서버 오류면 다시 시도 버튼을 보여주고, 누르면 다시 요청한다', async () => {
    let calls = 0
    const server = setup({}, () => {
      calls++
      return calls <= 2 ? { status: 500, body: { status: 500 } } : { body: [complex()] }
    })
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오' })

    // 5xx는 한 번 재시도한 뒤 오류 표시
    expect(await screen.findByText('데이터를 불러오지 못했어요')).toBeInTheDocument()
    expect(server.to(SEARCH)).toHaveLength(2)

    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))

    expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
    expect(server.to(SEARCH)).toHaveLength(3)
  })

  it('400이면 재시도하지 않고 다시 시도 버튼도 없다', async () => {
    const server = setup({}, () => ({ status: 400, body: { status: 400, detail: 'Validation failure' } }))
    renderWithProviders(<ExplorePage />, { route: '/?q=헬리오' })

    expect(await screen.findByText('요청을 처리할 수 없어요')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
    // 지금 페이지가 검색이라 "단지 검색으로 가기"는 자기 자신을 가리킨다
    expect(screen.queryByRole('link', { name: '단지 검색으로 가기' })).not.toBeInTheDocument()
    expect(server.to(SEARCH)).toHaveLength(1)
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
    expect(mapProps().area?.center).toMatchObject({ lat: 37.499077, lng: 127.112296 })
    expect(mapProps().area?.radius).toBe(1000)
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

describe('ExplorePage 모드 전환', () => {
  const NO_COORD = complex({ aptSeq: '11710-9', name: '좌표 없는 단지', lat: null, lng: null })
  const SEARCH_URL = '/?q=헬리오&sggCd=11710&lat=37.51&lng=127.01&r=2000'

  it('검색 모드는 반경 없이 좌표 있는 결과만 지도에 넘기고, 주변 단지는 요청하지 않는다', async () => {
    const server = setup({ 헬리오: [complex(), NO_COORD] })
    renderPage([SEARCH_URL])

    expect(await screen.findByText('좌표 없는 단지')).toBeInTheDocument()
    expect(mapProps().area).toBeUndefined()
    expect(mapProps().items).toEqual([
      { aptSeq: '11710-2884', name: '헬리오시티', lat: 37.499077, lng: 127.112296, tooltip: '헬리오시티 · 송파구 가락동' },
    ])
    expect(screen.queryByRole('group', { name: '반경' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '단지 검색' })).toBeInTheDocument()
    expect(document.title).toBe('단지 검색 · Dream APT')
    expect(server.to(NEARBY)).toHaveLength(0)
  })

  it('글자를 치는 동안에는 지도에 같은 배열을 넘긴다 (지도 보기가 되돌아가지 않게)', async () => {
    setup({ 헬리오: [complex()] })
    renderPage([SEARCH_URL])
    await screen.findByText('헬리오시티')
    const before = mapProps().items

    fireEvent.change(searchBox(), { target: { value: '헬리오시' } })

    expect(searchBox()).toHaveValue('헬리오시')
    expect(mapProps().items).toBe(before)
  })

  it('"주변 보기"는 그 단지를 중심으로 주변 모드가 되고, 뒤로 가면 검색 결과로 돌아온다', async () => {
    const server = setup({ 헬리오: [complex()] })
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    renderPage([SEARCH_URL])

    await userEvent.click(await screen.findByRole('button', { name: '헬리오시티 주변 보기' }))

    // 보던 반경(2km)과 고른 구는 유지한다
    expect(Object.fromEntries(urlParams())).toEqual({ sggCd: '11710', lat: '37.499077', lng: '127.112296', r: '2000' })
    expect(searchBox()).toHaveValue('')
    expect(mapProps().area).toMatchObject({ center: { lat: 37.499077, lng: 127.112296 }, radius: 2000 })
    expect(screen.getByRole('heading', { name: '주변 단지' })).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    await wait(400)
    expect(urlParams().has('q')).toBe(false)
    expect(server.to(NEARBY)).toHaveLength(1)

    await userEvent.click(screen.getByTestId('history-back'))
    expect(searchBox()).toHaveValue('헬리오')
    expect(screen.getByText('헬리오시티')).toBeInTheDocument()
    await wait(400)
    expect(urlParams().get('q')).toBe('헬리오')
  })

  it('좌표 없는 단지에는 "주변 보기"가 없다', async () => {
    setup({ 헬리오: [NO_COORD] })
    renderPage([SEARCH_URL])

    expect(await screen.findByText('좌표 없는 단지')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /주변 보기/ })).not.toBeInTheDocument()
    expect(mapProps().items).toEqual([])
  })

  it('검색 모드에서 지도를 누르면 그 위치의 주변 모드가 되고, 뒤로 가면 검색 결과로 돌아온다', async () => {
    setup({ 헬리오: [complex()] })
    renderPage([SEARCH_URL])
    await screen.findByText('헬리오시티')

    act(() => mapProps().onCenterChange(37.52, 127.02))

    expect(Object.fromEntries(urlParams())).toEqual({ sggCd: '11710', lat: '37.52', lng: '127.02', r: '2000' })
    await userEvent.click(screen.getByTestId('history-back'))
    expect(urlParams().get('q')).toBe('헬리오')
  })

  it('글자를 치고 300ms 안에 지도를 누르면 치던 검색어를 버린다', async () => {
    const server = setup({ 헬리오: [complex()] })
    renderPage(['/'])
    await screen.findByText('반경 안에 단지가 없어요')

    fireEvent.change(searchBox(), { target: { value: '헬리오' } })
    act(() => mapProps().onCenterChange(37.52, 127.02))

    expect(searchBox()).toHaveValue('')
    await wait(400)
    expect(location()).toBe('/?lat=37.52&lng=127.02&r=1000')
    expect(server.to(SEARCH)).toHaveLength(0)
  })

  it('검색어를 지우면 보던 중심·반경의 주변 모드로 돌아간다', async () => {
    const server = setup({ 헬리오: [complex()] })
    renderPage([SEARCH_URL])
    await screen.findByText('헬리오시티')

    await userEvent.clear(searchBox())

    expect(Object.fromEntries(urlParams())).toEqual({ sggCd: '11710', lat: '37.51', lng: '127.01', r: '2000' })
    await waitFor(() => expect(server.to(NEARBY)).toHaveLength(1))
    expect(Object.fromEntries(server.to(NEARBY)[0].searchParams)).toMatchObject({ lat: '37.51', lng: '127.01', radius: '2000' })
  })
})
