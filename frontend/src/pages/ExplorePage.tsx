import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { Schemas } from '../api/client'
import { complexSearchQuery, nearbyComplexesQuery, regionsQuery } from '../api/queries'
import { ErrorBoundary } from '../components/ErrorBoundary'
import type { MapItem } from '../components/MapView'
import { NearbyList } from '../components/NearbyList'
import { RadiusSelector } from '../components/RadiusSelector'
import { SearchBox } from '../components/SearchBox'
import { SearchResultList } from '../components/SearchResultList'
import { DISTRICT_CENTERS } from '../lib/districtCenters'
import { parseExploreParams } from '../lib/exploreParams'
import { formatDistance } from '../lib/format'
import { isInServiceArea, mapSearchParams, type MapState } from '../lib/mapParams'
import { searchTerm } from '../lib/searchTerm'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useSearchInput } from '../lib/useSearchInput'

// Leaflet(+CSS)은 따로 나눠 불러온다. 검색창과 목록은 지도를 기다리지 않고 먼저 뜬다
const MapView = lazy(() => import('../components/MapView').then((module) => ({ default: module.MapView })))

const NO_ITEMS: readonly MapItem[] = []

/**
 * 첫 화면: 검색창 + 지도 + 목록 (ADR 010 ⑦).
 * 모드는 URL이 정한다 (parseExploreParams): 검색어가 있으면 검색 결과, 없으면 중심에서 반경 안의 단지.
 * 검색 모드에서도 lat·lng·r는 URL에 남겨 두어, 검색어를 지우면 보던 곳으로 돌아간다.
 * 주소가 없거나 잘못되면 기본값(서울시청, 1km)으로 그리고 주소는 고치지 않는다. "/"가 처음 온 화면이라는 표시라서다
 */
export function ExplorePage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  // 중심·반경은 검색 모드에서도 읽는다. "주변 보기"를 누르면 보던 반경을 이어서 쓴다
  const { q, sggCd, lat, lng, radius, hasCenter } = parseExploreParams(params)
  const term = searchTerm(q) ?? ''
  const isSearch = term !== ''
  const title = isSearch ? '단지 검색' : '주변 단지'
  useDocumentTitle(title)

  const { input, changeInput, discardInput } = useSearchInput(q, setParams)
  const regions = useQuery(regionsQuery)
  const selectedRegion = regions.data?.find((region) => region.sggCd === sggCd)

  // 보이는 모드의 것만 요청한다
  const search = useQuery({ ...complexSearchQuery(term, sggCd), enabled: isSearch })
  const nearby = useQuery({ ...nearbyComplexesQuery(lat, lng, radius), enabled: !isSearch })

  const searchItems = search.data
  const nearbyItems = nearby.data?.items
  // 배열이 바뀌면 지도가 보기를 다시 맞추므로, 글자를 치는 동안 새로 만들지 않는다
  const mapItems = useMemo(
    () => (isSearch ? searchItems?.flatMap(toSearchMarker) : nearbyItems?.map(toNearbyMarker)) ?? NO_ITEMS,
    [isSearch, searchItems, nearbyItems],
  )

  const writeArea = useCallback(
    (next: MapState, options: { replace: boolean }) =>
      setParams((prev) => {
        const updated = new URLSearchParams(prev)
        updated.delete('q')
        for (const [key, value] of mapSearchParams(next)) updated.set(key, value)
        return updated
      }, options),
    [setParams],
  )

  /**
   * 그 위치의 주변 단지를 보여준다. 주변 모드 안에서 옮기는 것은 보기 설정이라 replace,
   * 검색 모드에서 넘어가는 것은 push다: 뒤로 가면 검색 결과로 돌아온다
   */
  const showNearby = useCallback(
    (nextLat: number, nextLng: number) => {
      // 멀리 축소한 뒤 한국 밖(바다 등)을 누르면 무시한다. URL에 쓰면 기본 중심(서울시청)으로 보정돼 엉뚱한 곳으로 튄다
      if (!isInServiceArea(nextLat, nextLng)) return
      discardInput()
      writeArea({ lat: nextLat, lng: nextLng, radius }, { replace: !isSearch })
    },
    [discardInput, writeArea, radius, isSearch],
  )

  const showNearbyFromList = (nextLat: number, nextLng: number) => {
    showNearby(nextLat, nextLng)
    // 목록 아래쪽에서 누르면 지도가 화면 밖이다
    window.scrollTo(0, 0)
  }

  const select = useCallback((aptSeq: string) => navigate(`/complexes/${encodeURIComponent(aptSeq)}`), [navigate])

  /**
   * 구를 고르면 검색 범위를 좁히고 지도도 그 구 중심으로 옮긴다. 전체 구로 돌리면 지도는 보던 곳에 둔다.
   * 주소에 중심이 없었으면(/?sggCd=11500) 구 중심을 보던 것이라, sggCd만 지우면 서울시청으로 튄다. 그때는 보던 중심을 적는다
   */
  function changeRegion(value: string) {
    const center = value ? DISTRICT_CENTERS.get(value) : hasCenter ? undefined : { lat, lng }
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        if (value) updated.set('sggCd', value)
        else updated.delete('sggCd')
        if (center) for (const [key, param] of mapSearchParams({ ...center, radius })) updated.set(key, param)
        return updated
      },
      { replace: true },
    )
  }

  return (
    <div className="space-y-4">
      <SearchBox input={input} onInputChange={changeInput} sggCd={sggCd} onRegionChange={changeRegion} />

      {selectedRegion && (
        <Link
          to={`/regions/${selectedRegion.sggCd}`}
          className="inline-block text-sm font-medium text-blue-700 underline-offset-2 hover:underline"
        >
          {selectedRegion.sggName} 거래량 보기 →
        </Link>
      )}

      {/* min-h: 모드가 바뀌어 반경 버튼이 없어져도 지도가 위아래로 움직이지 않게 */}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{title}</h1>
          {!isSearch && (
            <p className="mt-0.5 text-sm text-slate-500">지도를 클릭하면 그 위치를 중심으로 주변 단지를 찾아요</p>
          )}
        </div>
        {!isSearch && (
          <RadiusSelector
            value={radius}
            onChange={(next) => writeArea({ lat, lng, radius: next }, { replace: true })}
          />
        )}
      </div>

      {/* Leaflet은 pane·컨트롤에 z-index(400–1000)를 쓴다. isolate로 가둬 헤더 위로 올라오지 않게 한다.
          높이는 여기서 정한다. 지도를 불러오는 동안에도 같은 자리를 차지한다 */}
      <div className="isolate h-72 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-[420px]">
        {/* 배포 직후 옛 화면이 없어진 지도 파일을 찾으면 불러오기가 실패한다. 그래도 검색은 쓸 수 있게 한다 */}
        <ErrorBoundary
          fallback={
            <p role="alert" className="flex h-full items-center justify-center px-4 text-center text-sm text-slate-600">
              지도를 불러오지 못했어요. 새로고침해 보세요.
            </p>
          }
        >
          <Suspense fallback={null}>
            <MapView
              area={isSearch ? undefined : { center: { lat, lng }, radius }}
              items={mapItems}
              onCenterChange={showNearby}
              onSelect={select}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
      {isSearch ? (
        <SearchResultList
          query={search}
          term={term}
          regionName={selectedRegion?.sggName}
          onShowNearby={showNearbyFromList}
        />
      ) : (
        <NearbyList query={nearby} radius={radius} />
      )}
    </div>
  )
}

/** 좌표가 없는 단지(지오코딩 실패)는 목록에만 나온다 */
function toSearchMarker({ aptSeq, name, lat, lng, sggName, umdName }: Schemas['ComplexSearchItem']): MapItem[] {
  if (lat === null || lng === null) return []
  return [{ aptSeq, name, lat, lng, tooltip: `${name} · ${[sggName, umdName].filter(Boolean).join(' ')}` }]
}

function toNearbyMarker({ aptSeq, name, lat, lng, distanceM }: Schemas['NearbyComplex']): MapItem {
  return { aptSeq, name, lat, lng, tooltip: `${name} · ${formatDistance(distanceM)}` }
}
