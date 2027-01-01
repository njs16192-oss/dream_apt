import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ensureOk } from './client'
import { watchlistQuery } from './queries'

/**
 * PUT /api/me/watchlist/{aptSeq}. 이미 있어도 204, 없는 단지·면적은 404, 50개가 차 있으면 409.
 * areaGroup은 목표 면적. null이면 본문 없이 보내고, 서버는 이미 저장된 면적을 그대로 둔다
 */
export function useAddToWatchlist(aptSeq: string, areaGroup: number | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['me', 'watchlist', 'add'],
    mutationFn: async () => {
      const result = await api.PUT('/api/me/watchlist/{aptSeq}', {
        params: { path: { aptSeq } },
        ...(areaGroup !== null && { body: { areaGroup } }),
      })
      ensureOk(result)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: watchlistQuery.queryKey }),
  })
}

/** DELETE /api/me/watchlist/{aptSeq}. 목록에 없어도 204 */
export function useRemoveFromWatchlist(aptSeq: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['me', 'watchlist', 'remove'],
    mutationFn: async () => {
      const result = await api.DELETE('/api/me/watchlist/{aptSeq}', {
        params: { path: { aptSeq } },
      })
      ensureOk(result)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: watchlistQuery.queryKey }),
  })
}
