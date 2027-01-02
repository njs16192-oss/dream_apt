import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import type { SimulatorState } from '../lib/simulatorParams'
import { api, unwrap } from './client'

/** 검색 결과 최대 건수. 더 보기가 없어서, 이만큼 오면 검색어를 좁히라고 안내한다. */
export const SEARCH_LIMIT = 20

export const regionsQuery = queryOptions({
  queryKey: ['regions'],
  queryFn: () => api.GET('/api/regions').then(unwrap),
  // 수집 대상 구 목록은 앱이 떠 있는 동안 바뀌지 않는다
  staleTime: Infinity,
})

/** term은 searchTerm()을 거친 값(trim, 자모만 아님). */
export function complexSearchQuery(term: string, sggCd: string | null) {
  return queryOptions({
    queryKey: ['complexes', 'search', term, sggCd],
    queryFn: () =>
      api
        .GET('/api/complexes', { params: { query: { q: term, sggCd: sggCd ?? undefined, limit: SEARCH_LIMIT } } })
        .then(unwrap),
    // 검색어가 바뀌는 동안 이전 결과를 남겨 둔다 (화면에서 흐리게 표시)
    placeholderData: keepPreviousData,
  })
}

/** 반경 검색 최대 건수. 반경 안 단지가 더 많으면 가까운 순으로 이만큼만 오고 totalCount로 알 수 있다 */
export const NEARBY_LIMIT = 300

export function nearbyComplexesQuery(lat: number, lng: number, radius: number) {
  return queryOptions({
    queryKey: ['complexes', 'nearby', lat, lng, radius],
    queryFn: () =>
      api
        .GET('/api/complexes/nearby', { params: { query: { lat, lng, radius, limit: NEARBY_LIMIT } } })
        .then(unwrap),
    // 지도를 눌러 중심을 바꿀 때마다 새 쿼리가 된다. 목록이 비었다 채워지지 않게 이전 결과를 남긴다 (흐리게 표시)
    placeholderData: keepPreviousData,
  })
}

/** 거래 목록 한 페이지 건수 */
export const TRADE_PAGE_SIZE = 20

export function complexDetailQuery(aptSeq: string) {
  return queryOptions({
    queryKey: ['complexes', aptSeq],
    queryFn: () => api.GET('/api/complexes/{aptSeq}', { params: { path: { aptSeq } } }).then(unwrap),
  })
}

/** page는 API 기준(0부터). */
export function complexTradesQuery(aptSeq: string, areaGroup: number, page: number) {
  const queryKey = ['complexes', aptSeq, 'trades', areaGroup, page] as const
  return queryOptions({
    queryKey,
    queryFn: () =>
      api
        .GET('/api/complexes/{aptSeq}/trades', {
          params: { path: { aptSeq }, query: { areaGroup, page, size: TRADE_PAGE_SIZE } },
        })
        .then(unwrap),
    // 같은 단지·같은 면적에서 페이지만 넘길 때 이전 목록을 남긴다 (흐리게 표시).
    // 면적이 바뀌면 남기지 않는다: 다른 면적의 거래가 잠깐 보이면 헷갈린다
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === aptSeq && previousQuery.queryKey[3] === areaGroup ? previous : undefined,
  })
}

/** 면적 그룹 월별 가격. 전체 기간을 한 번 받아 화면에서 1년/3년/5년/전체로 자른다 (ADR 008 ②) */
export function complexMonthlyPricesQuery(aptSeq: string, areaGroup: number) {
  return queryOptions({
    queryKey: ['complexes', aptSeq, 'areas', areaGroup, 'monthly'],
    queryFn: () =>
      api
        .GET('/api/complexes/{aptSeq}/areas/{areaGroup}/monthly', { params: { path: { aptSeq, areaGroup } } })
        .then(unwrap),
  })
}

/**
 * 구 월별 거래량. 서버 최대 120개월을 한 번에 받아 화면에서 자른다 (ADR 008 ②).
 * from·to는 호출하는 쪽에서 서울 기준 이번 달로 정해 둘 다 보낸다 (RegionPage 참고).
 */
export function regionMonthlyVolumesQuery(sggCd: string, from: string, to: string) {
  return queryOptions({
    queryKey: ['regions', sggCd, 'monthly', from, to],
    queryFn: () =>
      api.GET('/api/regions/{sggCd}/monthly', { params: { path: { sggCd }, query: { from, to } } }).then(unwrap),
  })
}

/** 시뮬레이터에 입력한 금액 (만원). null은 입력하지 않음 */
export type MoveAmounts = Omit<SimulatorState, 'from' | 'to'>

/**
 * 두 집의 예상가와 필요한 돈. from·to는 "{aptSeq}:{면적}".
 * 보낸 금액을 결과와 함께 담는다: 금액을 고쳐 다시 계산하는 동안에도 화면의 항목과 총액이 같은 계산의 것이 되게
 */
export function moveEstimateQuery(from: string, to: string, amounts: MoveAmounts) {
  const queryKey = ['simulator', 'estimate', from, to, amounts] as const
  return queryOptions({
    queryKey,
    queryFn: async () => {
      const entered = Object.fromEntries(Object.entries(amounts).filter(([, value]) => value !== null))
      const result = await api.GET('/api/simulator/estimate', { params: { query: { from, to, ...entered } } })
      return { estimate: unwrap(result), amounts }
    },
    // 금액만 바꿨으면 이전 결과를 흐리게 남긴다. 집이 바뀌면 남기지 않는다: 다른 집의 금액이 보이면 헷갈린다
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === from && previousQuery.queryKey[3] === to ? previous : undefined,
  })
}

/** 두 집의 분기별 가격 차이. 전체 기간을 한 번 받아 화면에서 1년/3년/전체로 자른다 (ADR 013 ①) */
export function priceGapQuery(from: string, to: string) {
  return queryOptions({
    queryKey: ['simulator', 'gap', from, to],
    queryFn: () => api.GET('/api/simulator/gap', { params: { query: { from, to } } }).then(unwrap),
  })
}

/** 로그인한 회원 정보. 비로그인이면 null (오류 아님) */
export const ME_KEY = ['me'] as const

export const meQuery = queryOptions({
  queryKey: ME_KEY,
  queryFn: async () => {
    const result = await api.GET('/api/me')
    if (result.response.status === 401) return null
    return unwrap(result)
  },
  // 로그인·로그아웃 때 우리가 직접 캐시를 고치니 시간 기준으로 다시 물을 필요가 없다
  staleTime: Infinity,
})

/** 관심단지 최대 개수. 서버(WatchlistService.MAX_WATCHLIST)와 같다. 넘으면 추가가 409 */
export const WATCHLIST_MAX = 50

/**
 * 내 관심단지 (최근에 추가한 순서). 회원 데이터라 키가 ['me', …] 아래다.
 * 로그아웃·다른 계정 로그인 때 replaceMe가 지우고, 401이면 createQueryClient가 세션 만료로 처리한다.
 * 비로그인일 때 부르지 않도록 쓰는 쪽에서 enabled를 건다 (로그인 화면 안이면 필요 없음)
 */
export const watchlistQuery = queryOptions({
  queryKey: ['me', 'watchlist'],
  queryFn: () => api.GET('/api/me/watchlist').then(unwrap),
})

/**
 * 내 집과 목표 단지(관심단지 전체)의 가격 비교. 시뮬레이터와 같은 예상가다 (ADR 013 ⑧).
 * 키가 watchlistQuery 아래라서 ☆로 추가·해제하면 함께 무효화된다
 */
export const targetsQuery = queryOptions({
  queryKey: [...watchlistQuery.queryKey, 'targets'],
  queryFn: () => api.GET('/api/me/targets').then(unwrap),
})

/** 알림 한 페이지 건수 (서버 기본값과 같다) */
export const NOTIFICATION_PAGE_SIZE = 20

/** 내 신고가 알림 한 페이지. page는 API 기준(0부터). 회원 데이터라 ['me', …] 아래 */
export function notificationsQuery(page: number) {
  return queryOptions({
    queryKey: ['me', 'notifications', page],
    queryFn: () =>
      api.GET('/api/me/notifications', { params: { query: { page, size: NOTIFICATION_PAGE_SIZE } } }).then(unwrap),
    // 페이지를 넘기거나 읽음 처리 뒤 다시 받는 동안 목록을 남긴다 (흐리게 표시)
    placeholderData: keepPreviousData,
  })
}

/**
 * 안 읽은 알림 수. 목록과 따로 둔다: 목록은 페이지 하나만 보므로 전체 안 읽은 수를 알 수 없다.
 * 키가 ['me', 'notifications', …] 아래가 아니라서, 읽음 처리 뒤에는 두 키를 각각 무효화한다 (api/notifications.ts)
 */
export const unreadCountQuery = queryOptions({
  queryKey: ['me', 'unread-count'],
  queryFn: () => api.GET('/api/me/notifications/unread-count').then(unwrap),
  // 새 알림은 배치가 만든다. 헤더 배지가 따라가도록 60초마다 묻는다 (탭이 뒤에 있으면 쉰다: refetchIntervalInBackground 기본 false)
  refetchInterval: 60_000,
  // 다른 탭에서 읽었거나 로그아웃했을 수 있어 창으로 돌아오면 다시 묻는다 (401이면 세션 만료로 처리됨)
  refetchOnWindowFocus: true,
  // 포커스 refetch는 stale한 쿼리에만 걸린다. 전역 staleTime(5분)이면 돌아와도 묻지 않으므로 0
  staleTime: 0,
})
