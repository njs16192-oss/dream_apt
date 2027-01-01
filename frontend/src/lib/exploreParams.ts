import { DISTRICT_CENTERS } from './districtCenters'
import { DEFAULT_CENTER, isInServiceArea, parseMapParams, type MapState } from './mapParams'

export type ExploreState = MapState & {
  /** 옛 검색 링크(/?q=…)의 검색어. 없으면 빈 문자열 */
  q: string
  /** 고른 구. 검색 범위를 좁힌다 (주변 단지는 거르지 않는다). 전체 구면 null */
  sggCd: string | null
  /** 주소에 쓸 수 있는 위경도가 있었는지. false면 lat·lng는 구 중심이나 기본 중심이다 */
  hasCenter: boolean
}

/**
 * 첫 화면(/)의 URL 쿼리(?lat=&lng=&r=&sggCd=&q=)를 읽는다.
 * 지도 중심은 주소의 위경도 → 고른 구의 중심 → 서울시청 순서로 정한다. 보정 규칙은 parseMapParams와 같다
 */
export function parseExploreParams(params: URLSearchParams): ExploreState {
  const sggCd = params.get('sggCd') || null
  const fallback = DISTRICT_CENTERS.get(sggCd ?? '') ?? DEFAULT_CENTER
  return {
    ...parseMapParams(params, fallback),
    q: params.get('q') ?? '',
    sggCd,
    hasCenter: isInServiceArea(Number(params.get('lat')), Number(params.get('lng'))),
  }
}
