import { screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { mockApi } from '../test/mockApi'
import { renderWithProviders } from '../test/render'
import { ExplorePage } from './ExplorePage'

// 지도 파일을 못 불러온 상황 (배포 직후 옛 화면이 없어진 파일을 찾는 경우). lazy가 던지는 자리는 같다
vi.mock('../components/MapView', () => ({
  MapView: () => {
    throw new Error('Failed to fetch dynamically imported module')
  },
}))

beforeEach(() => {
  // React가 가둔 오류도 콘솔에 찍는다
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('지도를 못 불러와도 안내만 바뀌고 검색은 된다', async () => {
  mockApi({
    '/api/regions': { body: [] },
    '/api/complexes': {
      body: [
        {
          aptSeq: '11710-2884',
          name: '헬리오시티',
          sggCd: '11710',
          sggName: '송파구',
          umdName: '가락동',
          buildYear: 2018,
          lat: 37.499077,
          lng: 127.112296,
          recentTradeCount: 412,
        },
      ],
    },
  })
  renderWithProviders(<ExplorePage />, { route: '/?q=헬리오' })

  expect(await screen.findByText('지도를 불러오지 못했어요. 새로고침해 보세요.')).toBeInTheDocument()
  expect(await screen.findByText('헬리오시티')).toBeInTheDocument()
  expect(screen.getByRole('searchbox', { name: '단지명 또는 동' })).toHaveValue('헬리오')
})
