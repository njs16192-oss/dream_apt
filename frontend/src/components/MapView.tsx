import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import { CHART } from '../lib/chartTheme'

// ||: 배포 때 환경변수를 빈 문자열로 둬도 기본 타일을 쓴다 (??면 빈 문자열을 그대로 써서 타일이 안 나온다)
const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
// OSM 타일은 출처 표시가 필수이고, 단지 좌표는 행정안전부 데이터(공공누리 제1유형)라 함께 밝힌다 (ADR 010 ⑦)
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | 주소·좌표: 행정안전부'

/** 보여줄 반경도 마커도 없을 때(검색 결과 0건인 주소로 바로 들어온 경우 등)의 보기: 서울 전체 */
const SEOUL_VIEW: { center: L.LatLngTuple; zoom: number } = { center: [37.5665, 126.978], zoom: 11 }
/** 마커에 맞출 때의 최대 확대. 결과가 한 점에 모여 있어도 주변 길이 보이게 한다 */
const MARKER_MAX_ZOOM = 16

/** 지도에 찍을 단지. tooltip은 마커에 올렸을 때 보이는 문구 */
export type MapItem = { aptSeq: string; name: string; lat: number; lng: number; tooltip: string }

type Props = {
  /** 중심과 반경(m). 없으면 원·중심점을 그리지 않고 마커가 다 보이게 맞춘다 */
  area?: { center: { lat: number; lng: number }; radius: number }
  /** 배열이 바뀌면 마커를 다시 그리고, area가 없으면 보기도 다시 맞춘다. 같은 내용이면 같은 배열을 넘긴다 (useMemo) */
  items: readonly MapItem[]
  /** 지도 빈 곳(반경 원 안 포함)을 누르면 그 위치 */
  onCenterChange: (lat: number, lng: number) => void
  /** 단지 마커를 누르면. 이동은 페이지가 React Router로 한다 (location.href로 가면 앱을 다시 불러온다) */
  onSelect: (aptSeq: string) => void
}

/**
 * Leaflet 지도. 마커가 최대 수백 개라 canvas로 그린다 (preferCanvas).
 * 지도는 한 번 만들고 반경 원·마커만 바꾼다. StrictMode에서 effect가 두 번 돌아도 cleanup의 remove()로
 * "Map container is already initialized"를 막는다. 높이는 부모가 정한다 (불러오는 동안의 빈칸과 같게). Leaflet이 pane에 z-index를 쓰므로 부모가 isolate로 가둔다.
 */
export function MapView({ area, items, onCenterChange, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const areaRef = useRef<L.LayerGroup | null>(null)
  const markersRef = useRef<L.LayerGroup | null>(null)
  // 이벤트는 지도를 만들 때 한 번 건다. 콜백은 최신 것을 ref로 읽는다
  const onCenterChangeRef = useRef(onCenterChange)
  const onSelectRef = useRef(onSelect)
  useEffect(() => {
    onCenterChangeRef.current = onCenterChange
    onSelectRef.current = onSelect
  })

  useEffect(() => {
    // zoomAnimation: false — 줌 애니메이션은 끝 처리를 setTimeout으로 예약하는데 remove()가 이를 취소하지 않는다.
    // 중심·반경을 바꾸고 바로 다른 화면으로 가면 정리된 지도를 건드려 '_leaflet_pos' of undefined가 났다
    const map = L.map(containerRef.current!, { preferCanvas: true, zoomAnimation: false })
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map)
    map.on('click', (event: L.LeafletMouseEvent) => onCenterChangeRef.current(event.latlng.lat, event.latlng.lng))
    areaRef.current = L.layerGroup().addTo(map)
    markersRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      areaRef.current = null
      markersRef.current = null
    }
  }, [])

  const lat = area?.center.lat
  const lng = area?.center.lng
  const radius = area?.radius

  // 반경 원과 중심점. 둘 다 클릭 대상이 아니다(interactive: false): 원 안쪽을 눌러도 지도 클릭으로 가서 중심이 옮겨진다
  useEffect(() => {
    const map = mapRef.current!
    const layer = areaRef.current!
    layer.clearLayers()
    if (lat === undefined || lng === undefined || radius === undefined) return
    // 처음에는 지도에 아직 보기 영역이 없어 원이 투영되지 않는다. 그래서 circle.getBounds() 대신
    // 중심에서 지름만큼의 사각형으로 맞춘다 (원을 꼭 감싸는 크기다)
    map.fitBounds(L.latLng(lat, lng).toBounds(radius * 2), { padding: [12, 12] })
    L.circle([lat, lng], {
      radius,
      interactive: false,
      color: CHART.primary,
      weight: 1.5,
      fillOpacity: 0.06,
    }).addTo(layer)
    L.circleMarker([lat, lng], {
      radius: 4,
      interactive: false,
      color: '#0f172a',
      weight: 2,
      fillColor: '#ffffff',
      fillOpacity: 1,
    }).addTo(layer)
  }, [lat, lng, radius])

  const hasArea = area !== undefined

  // 단지 마커. 누르면 상세로 간다. bubblingMouseEvents: false라 같은 클릭이 지도 클릭(중심 이동)으로 번지지 않는다
  useEffect(() => {
    const markers = markersRef.current!
    markers.clearLayers()
    // 반경이 없으면 마커에 보기를 맞춘다. 마커도 없으면 보던 곳을 그대로 둔다
    if (!hasArea && items.length > 0) {
      const map = mapRef.current!
      if (items.length === 1) map.setView([items[0].lat, items[0].lng], MARKER_MAX_ZOOM)
      else map.fitBounds(L.latLngBounds(items.map((i) => [i.lat, i.lng])), { padding: [24, 24], maxZoom: MARKER_MAX_ZOOM })
    }
    for (const item of items) {
      L.circleMarker([item.lat, item.lng], {
        radius: 6,
        bubblingMouseEvents: false,
        color: '#ffffff',
        weight: 1,
        fillColor: CHART.primary,
        fillOpacity: 0.9,
      })
        .bindTooltip(item.tooltip)
        .on('click', () => onSelectRef.current(item.aptSeq))
        .addTo(markers)
    }
  }, [items, hasArea])

  // 위 두 effect가 보기를 정하지 않았으면 서울 전체를 본다. 보기 영역이 없으면 타일이 뜨지 않고 지도 클릭이 오류를 낸다.
  // 만들 때 미리 정하지 않는 이유: 곧바로 반경에 맞춰 옮기면 쓰지 않을 타일까지 요청한다
  useEffect(() => {
    const map = mapRef.current!
    if (map.getZoom() === undefined) map.setView(SEOUL_VIEW.center, SEOUL_VIEW.zoom)
  }, [])

  return <div ref={containerRef} role="region" aria-label="단지 지도" className="h-full w-full" />
}
