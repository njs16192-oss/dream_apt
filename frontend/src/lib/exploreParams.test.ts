import { describe, expect, it } from 'vitest'
import { parseExploreParams } from './exploreParams'
import { DEFAULT_CENTER, DEFAULT_RADIUS } from './mapParams'

const parse = (search: string) => parseExploreParams(new URLSearchParams(search))
const DEFAULT_NEARBY = { mode: 'nearby', ...DEFAULT_CENTER, radius: DEFAULT_RADIUS, hasCenter: false }

describe('parseExploreParams', () => {
  describe('검색 모드', () => {
    it('q가 있으면 검색 모드. 구가 없으면 sggCd는 null', () => {
      expect(parse('q=가락동')).toEqual({ mode: 'search', term: '가락동', sggCd: null })
      expect(parse('q=가락동&sggCd=11710')).toEqual({ mode: 'search', term: '가락동', sggCd: '11710' })
    })

    it('빈 sggCd는 전체 구(null)', () => {
      expect(parse('q=가락동&sggCd=')).toEqual({ mode: 'search', term: '가락동', sggCd: null })
    })

    it('위경도·반경이 남아 있어도 q가 이긴다', () => {
      expect(parse('lat=37.499077&lng=127.112296&r=2000&q=헬리오')).toEqual({
        mode: 'search',
        term: '헬리오',
        sggCd: null,
      })
    })

    it('term은 앞뒤 공백과 끝의 자모를 뗀 검색어', () => {
      expect(parse('q=%20롯ㄷ%20')).toEqual({ mode: 'search', term: '롯', sggCd: null })
    })
  })

  describe('주변 모드', () => {
    it('아무것도 없으면 기본 중심(서울시청)·1km, hasCenter는 false', () => {
      expect(parse('')).toEqual(DEFAULT_NEARBY)
    })

    it('위경도가 있으면 그 중심과 반경, hasCenter는 true', () => {
      expect(parse('lat=37.499077&lng=127.112296&r=2000')).toEqual({
        mode: 'nearby',
        lat: 37.499077,
        lng: 127.112296,
        radius: 2000,
        hasCenter: true,
      })
    })

    it('주소에 적힌 중심이 기본 중심과 같은 곳이어도 hasCenter는 true', () => {
      expect(parse('lat=37.5665&lng=126.978&r=1000')).toEqual({ ...DEFAULT_NEARBY, hasCenter: true })
    })

    it.each(['q=', 'q=%20%20', 'q=ㄹ'])('검색할 수 없는 q(%s)는 없는 것으로 본다', (search) => {
      expect(parse(search)).toEqual(DEFAULT_NEARBY)
      expect(parse(`${search}&lat=37.499077&lng=127.112296`)).toMatchObject({
        mode: 'nearby',
        lat: 37.499077,
        hasCenter: true,
      })
    })

    it.each(['lat=37.5', 'lng=127', 'lat=abc&lng=127', 'lat=&lng=127', 'lat=37.5&lng=140', 'lat=30&lng=127'])(
      '위경도가 하나라도 없거나 잘못되면(%s) 기본 중심이고 hasCenter는 false',
      (search) => {
        expect(parse(search)).toEqual(DEFAULT_NEARBY)
      },
    )

    it('중심이 없어도 반경은 쓰고, 선택지가 아닌 반경은 기본 1km', () => {
      expect(parse('r=3000')).toEqual({ ...DEFAULT_NEARBY, radius: 3000 })
      expect(parse('lat=37.499077&lng=127.112296&r=1500')).toMatchObject({ radius: DEFAULT_RADIUS, hasCenter: true })
    })

    it('구만 골랐으면 주변 모드 (주변 모드에서 구는 필터가 아니다)', () => {
      expect(parse('sggCd=11710')).toEqual(DEFAULT_NEARBY)
    })
  })
})
