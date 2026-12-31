import type { Radius } from './mapParams'
import { searchTerm } from './searchTerm'
import { isInServiceArea, parseMapParams } from './mapParams'

/**
 * 첫 화면(/)의 모드. URL이 정한다 (ADR 008).
 * - search: 검색 결과를 지도와 목록에 보여준다. term은 searchTerm()을 거친 값
 * - nearby: 중심에서 반경 안의 단지를 보여준다. hasCenter는 주소에 쓸 수 있는 위경도가 있었는지
 *   (false면 기본 중심이고, 화면이 "단지 이름이나 동으로 검색하세요" 안내를 보여준다)
 */
export type ExploreState =
  | { mode: 'search'; term: string; sggCd: string | null }
  | { mode: 'nearby'; lat: number; lng: number; radius: Radius; hasCenter: boolean }

/**
 * URL 쿼리(?q=&sggCd=&lat=&lng=&r=)로 모드를 정한다.
 * - 검색할 수 있는 q가 있으면 검색 모드가 이긴다 (lat·lng·r가 남아 있어도)
 * - q가 없거나, 공백·자모뿐이라 검색할 수 없으면 주변 모드
 * - 주변 모드의 위경도·반경 보정 규칙은 parseMapParams와 같다
 */
export function parseExploreParams(params: URLSearchParams): ExploreState {
  // 1) 검색할 수 있는 검색어가 있으면 검색 모드
  const term = searchTerm(params.get('q') ?? '')
  if (term !== null) {
    return { mode: 'search', term, sggCd: params.get('sggCd') || null }
  }

  // 2) 아니면 주변 모드. 위경도·반경 보정은 기존 함수가 해 준다
  const { lat, lng, radius } = parseMapParams(params)
  const hasCenter = isInServiceArea(Number(params.get('lat')), Number(params.get('lng')))
  return { mode: 'nearby', lat, lng, radius, hasCenter }
}