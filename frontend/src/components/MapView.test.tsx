import { render } from '@testing-library/react'
import L from 'leaflet'
import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MapView, type MapItem } from './MapView'

// 실제 Leaflet으로 그린다. jsdom이라 크기는 0이지만 지도 생성·레이어 갱신·정리 과정에서 오류가 없는지 본다.
// 화면 모양·클릭 동작과 "바꾸자마자 다른 화면으로 이동"은 브라우저에서 확인한다: jsdom의 requestAnimationFrame과
// 가짜 canvas에서는 갱신 직후 정리하면 남은 다시 그리기가 'clearRect' of undefined를 내지만, 실제 브라우저(Edge)에서는
// 같은 순서를 20번 반복해도 오류가 없었다 (줌 애니메이션 문제는 zoomAnimation: false로 고침)
const nextFrames = () => new Promise((resolve) => setTimeout(resolve, 100))
const item = (aptSeq: string, lat = 37.499077, lng = 127.112296): MapItem => ({
  aptSeq,
  name: '헬리오시티',
  lat,
  lng,
  tooltip: '헬리오시티 · 0m',
})

const props = { onCenterChange: vi.fn(), onSelect: vi.fn() }

describe('MapView', () => {
  beforeEach(() => {
    // jsdom에는 canvas 구현이 없다(getContext가 null). preferCanvas 렌더러가 부르는 2D 메서드를 아무것도 안 하는 것으로 둔다
    const noop2d = new Proxy({}, { get: (_target, key) => (key === 'canvas' ? undefined : () => {}) })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(noop2d as CanvasRenderingContext2D)
  })

  it('처음 그릴 때(지도에 보기 영역이 없을 때)도 반경에 맞춰 그리고, 바꾸고, 정리할 수 있다', async () => {
    // StrictMode: effect가 두 번 돌아도 같은 컨테이너에 지도를 두 번 만들지 않는다 (cleanup의 remove)
    const { container, rerender, unmount } = render(
      <StrictMode>
        <MapView area={{ center: { lat: 37.5, lng: 127.1 }, radius: 1000 }} items={[item('1')]} {...props} />
      </StrictMode>,
    )
    expect(container.querySelector('.leaflet-container')).not.toBeNull()

    rerender(
      <StrictMode>
        <MapView
          area={{ center: { lat: 37.51, lng: 127.0 }, radius: 3000 }}
          items={[item('1'), item('2')]}
          {...props}
        />
      </StrictMode>,
    )
    // 갱신으로 예약된 다시 그리기(requestAnimationFrame)가 끝난 뒤 정리한다 (위 주석)
    await nextFrames()
    unmount()
    expect(container.querySelector('.leaflet-container')).toBeNull()
    // 정리 뒤에도 남은 예약이 없어야 한다. 남아 있으면 테스트가 끝난 뒤 처리되지 않은 오류로 실패한다
    await nextFrames()
  })

  describe('반경 없이 마커만', () => {
    const TWO = [item('1', 37.49, 127.1), item('2', 37.51, 127.12)]

    it('원 없이 마커가 다 보이게 맞추고, 너무 가까이 확대하지 않는다', async () => {
      const circle = vi.spyOn(L, 'circle')
      const fitBounds = vi.spyOn(L.Map.prototype, 'fitBounds')
      render(<MapView items={TWO} {...props} />)

      expect(circle).not.toHaveBeenCalled()
      expect(fitBounds).toHaveBeenCalledTimes(1)
      const [bounds, options] = fitBounds.mock.calls[0]
      expect((bounds as L.LatLngBounds).toBBoxString()).toBe('127.1,37.49,127.12,37.51')
      expect(options).toMatchObject({ maxZoom: 16 })
      await nextFrames()
    })

    it('마커가 하나면 그 단지로 확대한다', async () => {
      const setView = vi.spyOn(L.Map.prototype, 'setView')
      render(<MapView items={[TWO[0]]} {...props} />)

      expect(setView.mock.calls).toEqual([[[37.49, 127.1], 16]])
      await nextFrames()
    })

    it('처음부터 0개면 서울 전체를 보고, 보다가 0개가 되면 보던 곳을 그대로 둔다', async () => {
      const setView = vi.spyOn(L.Map.prototype, 'setView')
      const { rerender } = render(<MapView items={[]} {...props} />)
      expect(setView.mock.calls).toEqual([[[37.5665, 126.978], 11]])

      rerender(<MapView items={[TWO[0]]} {...props} />)
      setView.mockClear()
      rerender(<MapView items={[]} {...props} />)
      expect(setView).not.toHaveBeenCalled()
      await nextFrames()
    })

    it('같은 배열로 다시 그리면 보기를 다시 맞추지 않는다 (사용자가 옮긴 지도를 되돌리지 않게)', async () => {
      const fitBounds = vi.spyOn(L.Map.prototype, 'fitBounds')
      const { rerender } = render(<MapView items={TWO} {...props} />)
      rerender(<MapView items={TWO} {...props} />)

      expect(fitBounds).toHaveBeenCalledTimes(1)
      await nextFrames()
    })

    it('반경이 있다가 없어지면 원을 지우고 마커에 맞추고, 다시 생기면 반경에 맞춘다', async () => {
      const area = { center: { lat: 37.5, lng: 127.1 }, radius: 1000 }
      const removed = vi.spyOn(L.LayerGroup.prototype, 'clearLayers')
      const circle = vi.spyOn(L, 'circle')
      const fitBounds = vi.spyOn(L.Map.prototype, 'fitBounds')
      const { rerender } = render(<MapView area={area} items={TWO} {...props} />)
      expect(fitBounds).toHaveBeenCalledTimes(1)
      removed.mockClear()

      rerender(<MapView items={TWO} {...props} />)
      expect(removed).toHaveBeenCalledTimes(2) // 반경 층, 마커 층
      expect(circle).toHaveBeenCalledTimes(1)
      expect((fitBounds.mock.calls[1][0] as L.LatLngBounds).toBBoxString()).toBe('127.1,37.49,127.12,37.51')

      rerender(<MapView area={area} items={TWO} {...props} />)
      expect(circle).toHaveBeenCalledTimes(2)
      expect(fitBounds).toHaveBeenCalledTimes(3)
      await nextFrames()
    })
  })
})
