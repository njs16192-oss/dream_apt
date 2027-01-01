import { describe, expect, it } from 'vitest'
import { DISTRICT_CENTERS } from './districtCenters'
import { parseExploreParams } from './exploreParams'
import { DEFAULT_CENTER, DEFAULT_RADIUS } from './mapParams'

const parse = (search: string) => parseExploreParams(new URLSearchParams(search))
const DEFAULT = { ...DEFAULT_CENTER, radius: DEFAULT_RADIUS, q: '', sggCd: null, hasCenter: false }
const GANGSEO = { lat: 37.549236, lng: 126.843129 }

describe('parseExploreParams', () => {
  it('아무것도 없으면 기본 중심(서울시청)·1km', () => {
    expect(parse('')).toEqual(DEFAULT)
  })

  it('구만 있으면 그 구 중심이고, 주소에 중심이 있던 것은 아니다', () => {
    expect(parse('sggCd=11500')).toEqual({ ...DEFAULT, ...GANGSEO, sggCd: '11500' })
    expect(parse('sggCd=11500&r=3000')).toMatchObject({ ...GANGSEO, radius: 3000 })
  })

  it('위경도가 있으면 구 중심보다 먼저다', () => {
    expect(parse('sggCd=11500&lat=37.499077&lng=127.112296&r=2000')).toEqual({
      lat: 37.499077,
      lng: 127.112296,
      radius: 2000,
      q: '',
      sggCd: '11500',
      hasCenter: true,
    })
  })

  it('주소에 적힌 중심이 기본 중심과 같은 곳이어도 hasCenter는 true', () => {
    expect(parse('lat=37.5665&lng=126.978&r=1000')).toEqual({ ...DEFAULT, hasCenter: true })
  })

  it.each(['lat=37.5', 'lng=127', 'lat=abc&lng=127', 'lat=&lng=127', 'lat=37.5&lng=140', 'lat=30&lng=127'])(
    '위경도가 하나라도 없거나 잘못되면(%s) 구 중심, 구도 없으면 기본 중심',
    (search) => {
      expect(parse(search)).toEqual(DEFAULT)
      expect(parse(`${search}&sggCd=11500`)).toMatchObject({ ...GANGSEO, hasCenter: false })
    },
  )

  it.each(['', '99999', 'constructor'])('모르는 구 코드(%s)면 기본 중심', (sggCd) => {
    expect(parse(`sggCd=${sggCd}`)).toMatchObject(DEFAULT_CENTER)
  })

  it('빈 sggCd는 전체 구(null)', () => {
    expect(parse('sggCd=').sggCd).toBeNull()
  })

  it('q는 적힌 그대로 읽는다', () => {
    expect(parse('q=헬리오&sggCd=11710')).toMatchObject({ q: '헬리오', sggCd: '11710' })
  })
})

describe('DISTRICT_CENTERS', () => {
  it('서울 25개 구가 모두 서울 안에 있다', () => {
    expect(DISTRICT_CENTERS.size).toBe(25)
    for (const [sggCd, { lat, lng }] of DISTRICT_CENTERS) {
      expect(sggCd).toMatch(/^11\d{3}$/)
      expect(lat > 37.42 && lat < 37.71, sggCd).toBe(true)
      expect(lng > 126.76 && lng < 127.19, sggCd).toBe(true)
    }
  })
})
