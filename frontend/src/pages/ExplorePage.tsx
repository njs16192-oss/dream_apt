import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useMemo, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { Schemas } from '../api/client'
import { nearbyComplexesQuery, regionsQuery } from '../api/queries'
import { ErrorBoundary } from '../components/ErrorBoundary'
import type { MapItem } from '../components/MapView'
import { NearbyList } from '../components/NearbyList'
import { RadiusSelector } from '../components/RadiusSelector'
import { SearchBox } from '../components/SearchBox'
import { DISTRICT_CENTERS } from '../lib/districtCenters'
import { parseExploreParams } from '../lib/exploreParams'
import { formatDistance } from '../lib/format'
import { isInServiceArea, mapSearchParams, type MapState } from '../lib/mapParams'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useComplexSearch } from '../lib/useComplexSearch'

// Leaflet(+CSS)은 따로 나눠 불러온다. 검색창과 목록은 지도를 기다리지 않고 먼저 뜬다
const MapView = lazy(() => import('../components/MapView').then((module) => ({ default: module.MapView })))

const NO_ITEMS: readonly MapItem[] = []

/**
 * 첫 화면: 검색창 + 지도 + 주변 단지 목록 (ADR 010 ⑦).
 * 지도와 목록은 늘 중심에서 반경 안의 단지다. 중심·반경은 URL이 정한다 (parseExploreParams).
 * 검색은 검색창 밑 자동완성 목록이 맡고, 단지를 골라야 중심이 그 단지로 바뀐다.
 * 주소에 중심이 없거나 잘못되면 구 중심이나 서울시청으로 그리고 주소는 고치지 않는다
 */
export function ExplorePage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { q, sggCd, lat, lng, radius, hasCenter } = parseExploreParams(params)
  useDocumentTitle('주변 단지')

  const search = useComplexSearch(q, sggCd)
  const regions = useQuery(regionsQuery)
  const selectedRegion = regions.data?.find((region) => region.sggCd === sggCd)

  const nearby = useQuery(nearbyComplexesQuery(lat, lng, radius))
  const nearbyItems = nearby.data?.items
  // 배열이 바뀌면 지도가 마커를 다시 그리므로, 글자를 치는 동안 새로 만들지 않는다
  const mapItems = useMemo(() => nearbyItems?.map(toMarker) ?? NO_ITEMS, [nearbyItems])

  /** 중심·반경을 주소에 쓴다. clearQuery면 주소에 남은 옛 검색어(q)도 지운다 */
  const writeArea = useCallback(
    (next: MapState, { replace, clearQuery }: { replace: boolean; clearQuery: boolean }) =>
      setParams(
        (prev) => {
          const updated = new URLSearchParams(prev)
          if (clearQuery) updated.delete('q')
          for (const [key, value] of mapSearchParams(next)) updated.set(key, value)
          return updated
        },
        { replace },
      ),
    [setParams],
  )

  const resetSearch = search.reset
  /** 지도를 눌러 중심을 옮긴다. 보기 설정이라 replace */
  const moveCenter = useCallback(
    (nextLat: number, nextLng: number) => {
      // 멀리 축소한 뒤 한국 밖(바다 등)을 누르면 무시한다. URL에 쓰면 기본 중심(서울시청)으로 보정돼 엉뚱한 곳으로 튄다
      if (!isInServiceArea(nextLat, nextLng)) return
      resetSearch()
      writeArea({ lat: nextLat, lng: nextLng, radius }, { replace: true, clearQuery: true })
    },
    [resetSearch, writeArea, radius],
  )

  /** 자동완성 목록에서 고른 단지. 뒤로 가면 보던 지도로 돌아오게 push. 좌표가 없으면(지오코딩 실패) 상세로 간다 */
  function selectComplex(item: Schemas['ComplexSearchItem']) {
    search.reset()
    if (item.lat === null || item.lng === null) select(item.aptSeq)
    else writeArea({ lat: item.lat, lng: item.lng, radius }, { replace: false, clearQuery: true })
  }

  // 목록이 열린 채 지도를 누른 것은 목록을 닫으려는 것이다. 그 클릭은 지도에 넘기지 않는다.
  // 클릭이 올 때는 이미 닫혀 있으므로 누르는 순간(pointerdown)에 기억해 둔다
  const closingPress = useRef(false)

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
      <SearchBox search={search} onSelect={selectComplex} sggCd={sggCd} onRegionChange={changeRegion} />

      {selectedRegion && (
        <Link
          to={`/regions/${selectedRegion.sggCd}`}
          className="inline-block text-sm font-medium text-blue-700 underline-offset-2 hover:underline"
        >
          {selectedRegion.sggName} 거래량 보기 →
        </Link>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">주변 단지</h1>
          <p className="mt-0.5 text-sm text-slate-500">지도를 클릭하면 그 위치를 중심으로 주변 단지를 찾아요</p>
        </div>
        <RadiusSelector
          value={radius}
          onChange={(next) => writeArea({ lat, lng, radius: next }, { replace: true, clearQuery: false })}
        />
      </div>

      {/* Leaflet은 pane·컨트롤에 z-index(400–1000)를 쓴다. isolate로 가둬 헤더 위로 올라오지 않게 한다.
          높이는 여기서 정한다. 지도를 불러오는 동안에도 같은 자리를 차지한다 */}
      <div
        className="isolate h-72 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-[420px]"
        onPointerDownCapture={() => {
          closingPress.current = search.expanded
        }}
        onClickCapture={(event) => {
          if (closingPress.current) event.stopPropagation()
          closingPress.current = false
        }}
      >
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
              area={{ center: { lat, lng }, radius }}
              items={mapItems}
              onCenterChange={moveCenter}
              onSelect={select}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
      <NearbyList query={nearby} radius={radius} />
    </div>
  )
}

function toMarker({ aptSeq, name, lat, lng, distanceM }: Schemas['NearbyComplex']): MapItem {
  return { aptSeq, name, lat, lng, tooltip: `${name} · ${formatDistance(distanceM)}` }
}
