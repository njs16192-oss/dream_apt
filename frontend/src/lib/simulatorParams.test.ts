import { describe, expect, it } from 'vitest'
import { homeParam, parseSimulatorParams, sharePath, withHome } from './simulatorParams'

const parse = (search: string) => parseSimulatorParams(new URLSearchParams(search))
const EMPTY = { from: null, to: null, fromPrice: null, toPrice: null, fromLoan: null, cash: null, loan: null }

const HELIO = { aptSeq: '11710-8865', areaGroup: 60 }
const PARKRIO = { aptSeq: '11710-6346', areaGroup: 85 }
const HOMES = 'from=11710-8865:60&to=11710-6346:85'

describe('homeParam', () => {
  it('면적을 모르면 단지 ID만 쓴다', () => {
    expect(homeParam(HELIO)).toBe('11710-8865:60')
    expect(homeParam({ ...HELIO, areaGroup: null })).toBe('11710-8865')
  })
})

describe('parseSimulatorParams', () => {
  it('아무것도 없으면 모두 null', () => {
    expect(parse('')).toEqual(EMPTY)
  })

  it('두 집과 금액을 모두 읽는다', () => {
    expect(parse(`${HOMES}&fromPrice=230000&toPrice=295000&fromLoan=30000&cash=20000&loan=40000`)).toEqual({
      from: HELIO,
      to: PARKRIO,
      fromPrice: 230000,
      toPrice: 295000,
      fromLoan: 30000,
      cash: 20000,
      loan: 40000,
    })
  })

  it('한 집만 있어도 읽는다', () => {
    expect(parse('to=11710-6346:85')).toEqual({ ...EMPTY, to: PARKRIO })
  })

  it.each(['11710-8865', '11710-8865:', '11710-8865:abc', '11710-8865:-60', '11710-8865:59.9', '11710-8865:12345'])(
    '면적이 없거나 잘못되면(%s) 단지는 살리고 면적만 null',
    (from) => {
      expect(parse(`from=${from}`).from).toEqual({ aptSeq: '11710-8865', areaGroup: null })
    },
  )

  it.each(['', ':60', '헬리오시티:60', '1171-8865:60', '117100-8865:60', '11710-:60', '11710-88a:60', 'x11710-8865:60'])(
    '단지 ID가 잘못되면(%s) 집이 null',
    (from) => {
      expect(parse(`from=${from}`).from).toBeNull()
    },
  )

  describe.each(['fromPrice', 'toPrice', 'fromLoan', 'cash', 'loan'] as const)('금액 %s', (key) => {
    it.each(['', ' ', 'abc', '-1', '1.5', '1e3', '0x10', '20,000', '10000001', '99999999999999999999'])(
      '잘못된 값(%s)은 null',
      (raw) => {
        expect(parse(new URLSearchParams({ [key]: raw }).toString())[key]).toBeNull()
      },
    )

    it('1부터 1,000억까지 받는다', () => {
      expect(parse(`${key}=1`)[key]).toBe(1)
      expect(parse(`${key}=10000000`)[key]).toBe(10_000_000)
    })
  })

  it.each(['fromPrice', 'toPrice'] as const)('%s 0은 null (서버가 1부터 받는다)', (key) => {
    expect(parse(`${key}=0`)[key]).toBeNull()
  })

  it.each(['fromLoan', 'cash', 'loan'] as const)('%s 0은 입력한 0이다', (key) => {
    expect(parse(`${key}=0`)[key]).toBe(0)
  })

  it('잘못된 값이 있어도 나머지는 읽는다', () => {
    expect(parse(`${HOMES}&cash=abc&loan=40000`)).toEqual({ ...EMPTY, from: HELIO, to: PARKRIO, loan: 40000 })
  })
})

describe('withHome', () => {
  it('집을 바꾸면 그 집의 가격만 지우고 나머지는 그대로 둔다', () => {
    const params = new URLSearchParams(`${HOMES}&fromPrice=230000&toPrice=295000&fromLoan=30000&cash=20000`)

    expect(Object.fromEntries(withHome(params, 'from', { aptSeq: '11680-1', areaGroup: null }))).toEqual({
      from: '11680-1',
      to: '11710-6346:85',
      toPrice: '295000',
      fromLoan: '30000',
      cash: '20000',
    })
    expect(Object.fromEntries(withHome(params, 'to', HELIO))).toEqual({
      from: '11710-8865:60',
      to: '11710-8865:60',
      fromPrice: '230000',
      fromLoan: '30000',
      cash: '20000',
    })
    // 받은 쿼리는 바꾸지 않는다
    expect(params.get('fromPrice')).toBe('230000')
  })
})

describe('sharePath', () => {
  /** 공유 링크를 경로와 쿼리로 나눈다. ':'가 %3A로 바뀌어도 같은 주소라 글자 그대로 비교하지 않는다 */
  function share(search: string) {
    const url = new URL(sharePath(new URLSearchParams(search)), 'https://example.com')
    return { pathname: url.pathname, query: Object.fromEntries(url.searchParams) }
  }

  // 이 화면의 가장 중요한 안전장치. 주소에는 새로고침을 위해 현금·대출이 남아 있지만 남에게 보내는 링크에는 없어야 한다
  it('주소에 cash·loan·fromLoan이 있어도 공유 링크에는 빠진다', () => {
    const search = `${HOMES}&fromLoan=31111&cash=22222&loan=43333`
    expect(share(search)).toEqual({
      pathname: '/simulator',
      query: { from: '11710-8865:60', to: '11710-6346:85' },
    })
    // 다른 이름이나 # 뒤에 섞여 나가는 것까지 막는다
    expect(sharePath(new URLSearchParams(search))).not.toMatch(/cash|loan|31111|22222|43333/i)
  })

  it.each(['cash', 'loan', 'fromLoan'])('%s 하나만 있어도 빠진다', (key) => {
    expect(share(`${HOMES}&${key}=22222`).query).toEqual({ from: '11710-8865:60', to: '11710-6346:85' })
  })

  it('모르는 값도 빠진다 (개인 금액이 새로 생겨도 새지 않게)', () => {
    expect(share(`${HOMES}&income=12000&period=1y`).query).toEqual({ from: '11710-8865:60', to: '11710-6346:85' })
  })

  it('직접 입력한 가격은 남긴다', () => {
    expect(share(`${HOMES}&fromPrice=230000&toPrice=295000&cash=20000`).query).toEqual({
      from: '11710-8865:60',
      to: '11710-6346:85',
      fromPrice: '230000',
      toPrice: '295000',
    })
  })

  it('없거나 쓸 수 없는 값은 넣지 않는다', () => {
    expect(share('from=11710-8865:abc&to=x&toPrice=-1').query).toEqual({ from: '11710-8865' })
  })

  it('넣을 값이 없으면 경로만', () => {
    expect(sharePath(new URLSearchParams('cash=20000'))).toBe('/simulator')
  })
})
