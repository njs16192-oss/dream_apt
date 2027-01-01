import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Schemas } from '../api/client'
import { mockApi, type MockResponse } from '../test/mockApi'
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

const ESTIMATE = '/api/simulator/estimate'

const price = (amount: number, overrides: Partial<Schemas['PriceEstimate']> = {}): Schemas['PriceEstimate'] => ({
  amount,
  months: 6,
  count: 9,
  fewTrades: false,
  provisional: false,
  ...overrides,
})

type EstimateOptions = {
  from?: Schemas['PriceEstimate'] | null
  to?: Schemas['PriceEstimate'] | null
  cost?: Partial<Schemas['MoveCost']>
}

/** 서버처럼: 입력한 가격이 있으면 그 가격, 없으면 예상가. 한 집이라도 가격이 없으면 cost는 null. 세금·보수는 고정값 */
function estimateRoute({ from = price(230000), to = price(295000), cost = {} }: EstimateOptions = {}) {
  return (url: URL): MockResponse => {
    const number = (key: string) => (url.searchParams.has(key) ? Number(url.searchParams.get(key)) : null)
    const home = (side: 'from' | 'to', estimate: Schemas['PriceEstimate'] | null) => {
      const [aptSeq, area] = url.searchParams.get(side)!.split(':')
      return { aptSeq, name: side, areaGroup: Number(area), estimate, price: number(`${side}Price`) ?? estimate?.amount ?? null }
    }
    const [fromHome, toHome] = [home('from', from), home('to', to)]
    const costs = { acquisitionTax: 8850, educationTax: 885, ruralTax: 0, buyBrokerage: 2065, sellBrokerage: 1610 }
    const body: Schemas['MoveEstimate'] = {
      baseDate: '2026-10-25',
      provisionalFrom: '2026-09',
      from: fromHome,
      to: toHome,
      cost:
        fromHome.price === null || toHome.price === null
          ? null
          : {
              ...costs,
              requiredAmount:
                toHome.price - fromHome.price + (number('fromLoan') ?? 0) + 13410 - (number('cash') ?? 0) - (number('loan') ?? 0),
              capitalGainsTaxNotice: false,
              luxuryHomeNotice: false,
              ruleDate: '2027-01-01',
              ...cost,
            },
    }
    return { body }
  }
}

const GAP = '/api/simulator/gap'

/** [분기, 지금 집 중앙값, 목표 집 중앙값, 집계 중] */
type Quarter = [string, number | null, number | null, boolean?]

function gapBody(quarters: Quarter[]): Schemas['PriceGap'] {
  return {
    baseDate: '2026-10-25',
    provisionalFrom: '2026-09',
    from: { aptSeq: '11710-8865', name: '헬리오시티', areaGroup: 60 },
    to: { aptSeq: '11710-6346', name: '파크리오', areaGroup: 85 },
    quarters: quarters.map(([startMonth, fromMedian, toMedian, provisional = false]) => ({
      startMonth,
      fromMedian,
      fromCount: fromMedian === null ? 0 : 5,
      toMedian,
      toCount: toMedian === null ? 0 : 7,
      gap: fromMedian === null || toMedian === null ? null : toMedian - fromMedian,
      provisional,
    })),
  }
}

const QUARTERS: Quarter[] = [
  ['2021-01', 150000, 140000],
  ['2024-01', 200000, 195000],
  ['2026-04', 220000, null],
  ['2026-07', 230000, 295000, true],
]

function setup(
  route: string,
  estimate: (url: URL) => MockResponse | Promise<MockResponse> = estimateRoute(),
  gap: MockResponse = { body: gapBody(QUARTERS) },
) {
  const server = mockApi({
    [ESTIMATE]: estimate,
    [GAP]: gap,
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

const HOMES = 'from=11710-8865:60&to=11710-6346:85'
const HOME_QUERY = { from: '11710-8865:60', to: '11710-6346:85' }
const field = (label: string) => screen.findByRole('textbox', { name: `${label} (만원)` })
/** 계산 요청에 실린 금액들 (요청 순서대로) */
const sentAmounts = (server: ReturnType<typeof setup>) =>
  server.to(ESTIMATE).map((url) => {
    const { from: _from, to: _to, ...amounts } = Object.fromEntries(url.searchParams)
    return amounts
  })
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const row = (label: string) => screen.queryByText(label)?.nextElementSibling?.textContent

describe('SimulatorPage 필요한 돈', () => {
  it('두 집이 정해지면 예상가로 계산하고 항목과 근거를 보여준다', async () => {
    const server = setup(`/simulator?${HOMES}&fromLoan=30000&cash=20000&loan=40000`)

    expect(await screen.findByText('4억 8,410만 부족해요')).toBeInTheDocument()
    expect(row('목표 집 가격')).toBe('+29억 5,000만')
    expect(row('지금 집 가격')).toBe('−23억')
    expect(row('지금 집에 남은 대출')).toBe('+3억')
    expect(row('취득세')).toBe('+8,850만')
    expect(row('내 현금')).toBe('−2억')
    expect(row('새 대출')).toBe('−4억')
    expect(row('농어촌특별세')).toBeUndefined()
    expect(screen.getByText('예상가 23억 · 최근 6개월 9건의 중앙값')).toBeInTheDocument()
    expect(screen.getByText(/2027.01.01 기준/)).toBeInTheDocument()
    expect(screen.queryByText(/입력하지 않은 금액/)).not.toBeInTheDocument()
    expect(sentAmounts(server)).toEqual([{ fromLoan: '30000', cash: '20000', loan: '40000' }])
  })

  it('남으면 남는다고, 0이면 딱 맞는다고 쓴다', async () => {
    setup(`/simulator?${HOMES}&cash=100000`)
    expect(await screen.findByText('2억 1,590만 남아요')).toBeInTheDocument()

    await userEvent.clear(await field('내 현금'))
    await userEvent.type(await field('내 현금'), '78410{Enter}')
    expect(await screen.findByText('딱 맞아요')).toBeInTheDocument()
  })

  it('잘못된 면적으로는 요청하지 않고, 두 집이 같아도 요청하지 않는다', async () => {
    const server = setup('/simulator?from=11710-8865:999&to=11710-8865:85')

    expect(await screen.findByText(/두 집이 같아요/)).toBeInTheDocument()
    expect(server.to(ESTIMATE)).toHaveLength(0)
    expect(screen.queryByRole('button', { name: '링크 복사' })).not.toBeInTheDocument()
  })

  it('해당할 때만 농어촌특별세, 양도세, 고급주택 안내를 보여준다', async () => {
    setup(`/simulator?${HOMES}`, estimateRoute({ cost: { ruralTax: 590, capitalGainsTaxNotice: true, luxuryHomeNotice: true } }))

    await waitFor(() => expect(row('농어촌특별세')).toBe('+590만'))
    expect(screen.getByText(/양도세가 생길 수 있어요/)).toBeInTheDocument()
    expect(screen.getByText(/고급주택이면/)).toBeInTheDocument()
  })

  it('해당하지 않으면 양도세, 고급주택 안내가 없다', async () => {
    setup(`/simulator?${HOMES}`)

    await screen.findByText(/부족해요/)
    expect(screen.queryByText(/양도세/)).not.toBeInTheDocument()
    expect(screen.queryByText(/고급주택/)).not.toBeInTheDocument()
  })

  it('계산에 실패하면 결과 자리에만 알리고 입력칸은 남긴다', async () => {
    setup(`/simulator?${HOMES}&cash=20000`, () => ({ status: 500, body: { status: 500 } }))

    expect(await screen.findByText('데이터를 불러오지 못했어요')).toBeInTheDocument()
    expect(await field('내 현금')).toHaveValue('20000')
  })

  it('다시 계산하는 동안 항목과 총액은 이전 계산의 것으로 함께 남는다', async () => {
    let calls = 0
    const respond = estimateRoute()
    setup(`/simulator?${HOMES}&cash=20000`, (url) => (calls++ === 0 ? respond(url) : new Promise(() => {})))
    await screen.findByText('5억 8,410만 부족해요')

    await userEvent.clear(await field('내 현금'))
    await userEvent.type(await field('내 현금'), '50000{Enter}')

    await waitFor(() => expect(query().cash).toBe('50000'))
    expect(screen.getByText('5억 8,410만 부족해요')).toBeInTheDocument()
    expect(row('내 현금')).toBe('−2억')
  })
})

describe('SimulatorPage 가격 칸', () => {
  it('입력한 가격으로 계산하고, 비우면 주소에서 빠지고 예상가로 계산한다', async () => {
    const server = setup(`/simulator?${HOMES}&fromPrice=250000`)
    await waitFor(() => expect(row('지금 집 가격')).toBe('−25억'))

    await userEvent.clear(await field('지금 집 가격'))

    await waitFor(() => expect(row('지금 집 가격')).toBe('−23억'))
    expect(query()).toEqual(HOME_QUERY)
    expect(sentAmounts(server)).toEqual([{ fromPrice: '250000' }, {}])
  })

  it.each([
    ['입력한 가격이 있을 때', '&fromPrice=250000', '−25억'],
    ['예상가를 쓰고 있을 때', '', '−23억'],
  ])('0은 안내만 하고 주소와 계산은 그대로다 (%s)', async (_name, extra, shown) => {
    const server = setup(`/simulator?${HOMES}${extra}`)
    await waitFor(() => expect(row('지금 집 가격')).toBe(shown))
    const before = query()

    const input = await field('지금 집 가격')
    fireEvent.change(input, { target: { value: '0' } })
    await wait(600)
    fireEvent.blur(input)

    expect(input).toHaveValue('0')
    expect(input).toHaveAccessibleDescription('가격은 0보다 커야 해요. 계산에는 반영하지 않았어요.')
    expect(input).toBeInvalid()
    expect(query()).toEqual(before)
    expect(row('지금 집 가격')).toBe(shown)
    expect(server.to(ESTIMATE)).toHaveLength(1)
  })

  it('"예상가로 되돌리기"는 칸을 비우고 칸으로 돌아간다', async () => {
    setup(`/simulator?${HOMES}&toPrice=300000`)

    await userEvent.click(await screen.findByRole('button', { name: '예상가로 되돌리기' }))

    expect(await field('목표 집 가격')).toHaveValue('')
    expect(await field('목표 집 가격')).toHaveFocus()
    expect(query()).toEqual(HOME_QUERY)
    await waitFor(() => expect(row('목표 집 가격')).toBe('+29억 5,000만'))
  })

  it('예상가가 없으면 입력을 안내하고, 입력하면 계산한다', async () => {
    setup(`/simulator?${HOMES}`, estimateRoute({ to: null }))

    expect(await screen.findByText('목표 집의 예상가가 없어요. 아래에 가격을 입력하면 계산해요.')).toBeInTheDocument()
    expect(await field('목표 집 가격')).toHaveAccessibleDescription('최근 12개월 거래가 없어요. 가격을 입력해 주세요.')
    expect(await field('지금 집 가격')).toHaveAccessibleDescription('비워 두면 예상가로 계산해요')

    await userEvent.type(await field('목표 집 가격'), '300000')
    await waitFor(() => expect(row('목표 집 가격')).toBe('+30억'))
  })

  it('거래가 적거나 집계 중이면 예상가 옆에 적는다', async () => {
    setup(`/simulator?${HOMES}`, estimateRoute({ from: price(230000, { months: 12, count: 2, fewTrades: true, provisional: true }) }))

    expect(
      await screen.findByText('예상가 23억 · 최근 12개월 2건의 중앙값 · 거래 적음 · 집계 중인 거래 포함'),
    ).toBeInTheDocument()
  })

  it('가격을 치자마자 면적을 바꾸면 그 가격이 새 면적에 들어가지 않는다', async () => {
    setup(`/simulator?${HOMES}`)
    fireEvent.change(await field('지금 집 가격'), { target: { value: '230000' } })

    // 칸을 떠나는 이벤트 없이 바로 바꾼다
    fireEvent.change(await areaSelect('지금 집'), { target: { value: '85' } })
    await wait(600)

    expect(query()).toEqual({ from: '11710-8865:85', to: '11710-6346:85' })
    expect(await field('지금 집 가격')).toHaveValue('')
  })
})

describe('SimulatorPage 현금·대출 칸', () => {
  const FIELDS = [
    ['지금 집에 남은 대출', 'fromLoan'],
    ['내 현금', 'cash'],
    ['새 대출', 'loan'],
  ] as const

  it.each(FIELDS)('%s: 비우면 주소와 요청에서 빠진다', async (label, key) => {
    const server = setup(`/simulator?${HOMES}&${key}=20000`)

    await userEvent.clear(await field(label))

    await waitFor(() => expect(query()).toEqual(HOME_QUERY))
    await waitFor(() => expect(sentAmounts(server)).toEqual([{ [key]: '20000' }, {}]))
    expect(await field(label)).toHaveAccessibleDescription('비워 두면 0으로 계산해요')
    expect(await screen.findByText(/입력하지 않은 금액/)).toHaveTextContent(key === 'fromLoan' ? '남은 대출' : label)
  })

  it.each(FIELDS)('%s: 0은 오류가 아니라 값이라 주소에 %s=0으로 남는다', async (label, key) => {
    const server = setup(`/simulator?${HOMES}`)

    await userEvent.type(await field(label), '0')

    await waitFor(() => expect(query()).toEqual({ ...HOME_QUERY, [key]: '0' }))
    expect(await field(label)).toHaveValue('0')
    expect(await field(label)).toBeValid()
    await waitFor(() => expect(sentAmounts(server)).toEqual([{}, { [key]: '0' }]))
    await waitFor(() => expect(row(label)).toBe('0만'))
  })

  it('주소의 cash=0으로 열면 빈 칸이 아니라 0이 적혀 있다', async () => {
    setup(`/simulator?${HOMES}&cash=0`)

    expect(await field('내 현금')).toHaveValue('0')
    expect(await field('새 대출')).toHaveValue('')
    expect(await screen.findByText('입력하지 않은 금액(남은 대출, 새 대출)은 0으로 계산했어요.')).toBeInTheDocument()
  })

  it('이어 쳐도 멈춘 뒤 한 번만 반영하고, 뒤로 가기에 쌓이지 않는다', async () => {
    const server = setup(`/simulator?${HOMES}`)

    await userEvent.type(await field('내 현금'), '45000')

    expect(await field('내 현금')).toHaveAccessibleDescription('4억 5,000만')
    await waitFor(() => expect(query().cash).toBe('45000'))
    expect(sentAmounts(server)).toEqual([{}, { cash: '45000' }])
    back()
    expect(screen.getByTestId('location')).toHaveTextContent('/start')
  })

  it('칸을 떠나면 기다리지 않고 바로 반영한다', async () => {
    setup(`/simulator?${HOMES}`)
    const input = await field('내 현금')

    fireEvent.change(input, { target: { value: '20000' } })
    expect(query().cash).toBeUndefined()
    fireEvent.blur(input)

    expect(query().cash).toBe('20000')
  })
})

describe('SimulatorPage 공유', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
  })
  function mockClipboard(writeText: (text: string) => Promise<void>) {
    const spy = vi.fn(writeText)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: spy } })
    return spy
  }
  const PRIVATE = '&fromLoan=31111&cash=22222&loan=43333'

  it('복사한 링크에 현금과 대출이 없고, 주소창에는 그대로 남는다', async () => {
    const writeText = mockClipboard(async () => {})
    setup(`/simulator?${HOMES}&toPrice=300000${PRIVATE}`)

    fireEvent.click(await screen.findByRole('button', { name: '링크 복사' }))

    expect(await screen.findByText('복사했어요. 현금과 대출은 링크에 넣지 않았어요.')).toBeInTheDocument()
    expect(writeText).toHaveBeenCalledTimes(1)
    const copied = writeText.mock.calls[0][0]
    const url = new URL(copied)
    expect(url.origin + url.pathname).toBe(`${window.location.origin}/simulator`)
    expect(Object.fromEntries(url.searchParams)).toEqual({ ...HOME_QUERY, toPrice: '300000' })
    expect(copied).not.toMatch(/cash|loan|31111|22222|43333/i)
    expect(query()).toMatchObject({ fromLoan: '31111', cash: '22222', loan: '43333' })
  })

  it('복사할 수 없으면 현금과 대출을 뺀 링크를 보여준다', async () => {
    mockClipboard(() => Promise.reject(new Error('거부')))
    setup(`/simulator?${HOMES}${PRIVATE}`)

    fireEvent.click(await screen.findByRole('button', { name: '링크 복사' }))

    const shown = await screen.findByRole<HTMLInputElement>('textbox', { name: '공유 링크' })
    expect(Object.fromEntries(new URL(shown.value).searchParams)).toEqual(HOME_QUERY)
    expect(shown.value).not.toMatch(/cash|loan|31111|22222|43333/i)
  })

  it('복사한 뒤 가격을 바꾸면 복사했다는 안내를 지운다', async () => {
    mockClipboard(async () => {})
    setup(`/simulator?${HOMES}`)
    fireEvent.click(await screen.findByRole('button', { name: '링크 복사' }))
    await screen.findByText(/복사했어요/)

    await userEvent.type(await field('목표 집 가격'), '300000{Enter}')

    expect(screen.queryByText(/복사했어요/)).not.toBeInTheDocument()
  })
})

describe('SimulatorPage 가격 차이 추이', () => {
  // jsdom에는 크기가 없어 차트는 그려지지 않는다. 같은 값을 쓰는 표로 확인한다
  const findSection = async () => within(await screen.findByRole('region', { name: '가격 차이 추이' }))
  const tableRows = async () => {
    const table = await (await findSection()).findByRole('table', { hidden: true })
    return within(table)
      .getAllByRole('row', { hidden: true })
      .slice(1)
      .map((tr) => [...tr.children].map((cell) => cell.textContent))
  }
  const LATEST = [
    ['26.3분기집계 중', '23억5건', '29억 5,000만7건', '+6억 5,000만'],
    ['26.2분기', '22억5건', '거래 없음', '–'],
  ]

  it('기본 3년의 차이를 최신순 표로 보여주고, 빈 분기는 줄을 두지 않는다', async () => {
    const server = setup(`/simulator?${HOMES}`)
    const section = await findSection()

    expect(await tableRows()).toEqual([...LATEST, ['24.1분기', '20억5건', '19억 5,000만7건', '−5,000만']])
    expect(server.to(GAP).map((url) => Object.fromEntries(url.searchParams))).toEqual([HOME_QUERY])
    expect(section.getByText('지금 집: 헬리오시티 60㎡')).toBeInTheDocument()
    expect(section.getByText('목표 집: 파크리오 85㎡')).toBeInTheDocument()
  })

  it('기간을 바꿔도 다시 요청하지 않고, 금액은 주소에 남는다', async () => {
    const server = setup(`/simulator?${HOMES}&cash=20000`)
    const section = await findSection()
    await tableRows()

    await userEvent.click(section.getByRole('button', { name: '1년' }))
    expect(await tableRows()).toEqual(LATEST)
    expect(query()).toEqual({ ...HOME_QUERY, cash: '20000', period: '1y' })

    await userEvent.click(section.getByRole('button', { name: '전체' }))
    expect(await tableRows()).toHaveLength(4)
    expect(server.to(GAP)).toHaveLength(1)
  })

  it('금액을 바꿔도 추이는 다시 요청하지 않는다', async () => {
    const server = setup(`/simulator?${HOMES}`)
    await tableRows()

    await userEvent.type(await field('내 현금'), '20000{Enter}')

    await waitFor(() => expect(server.to(ESTIMATE)).toHaveLength(2))
    expect(server.to(GAP)).toHaveLength(1)
  })

  it('기간은 1년·3년·전체이고, 주소의 5년은 기본(3년)으로 본다', async () => {
    setup(`/simulator?${HOMES}&period=5y`)
    const section = await findSection()

    expect(await tableRows()).toHaveLength(3)
    const buttons = within(section.getByRole('group', { name: '기간' })).getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual(['1년', '3년', '전체'])
    expect(section.getByRole('button', { name: '3년' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('두 집 모두 거래가 있는 분기가 없으면 차이 대신 알린다', async () => {
    setup(`/simulator?${HOMES}`, undefined, { body: gapBody([['2026-01', 210000, null], ['2026-04', null, 290000]]) })
    const section = await findSection()

    expect(await section.findByText('두 집 모두 거래가 있는 분기가 없어요')).toBeInTheDocument()
    expect(await tableRows()).toHaveLength(2)
  })

  it('기간 안에 거래가 없으면 기간을 늘려 보라고 한다', async () => {
    setup(`/simulator?${HOMES}`, undefined, { body: gapBody([['2021-01', 150000, 140000]]) })
    const section = await findSection()

    expect(await section.findByText('이 기간에는 거래가 없어요')).toBeInTheDocument()
    await userEvent.click(section.getByRole('button', { name: '전체' }))
    expect(await tableRows()).toHaveLength(1)
  })

  it('추이를 못 불러와도 필요한 돈은 보여준다', async () => {
    setup(`/simulator?${HOMES}`, undefined, { status: 500, body: { status: 500 } })
    const section = await findSection()

    expect(await section.findByText('데이터를 불러오지 못했어요')).toBeInTheDocument()
    expect(await screen.findByText('7억 8,410만 부족해요')).toBeInTheDocument()
  })
})
