import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ensureOk, type Schemas } from './client'
import { targetsQuery } from './queries'

/**
 * PUT /api/me/home. 저장하거나 바꾼다. 없는 단지·면적은 404.
 * 보내는 것은 단지와 면적뿐이다. 금액은 서버에 저장하지 않는다 (ADR 013 ⑤)
 */
export function useSaveHome() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['me', 'home', 'save'],
    mutationFn: async ({ aptSeq, areaGroup }: Schemas['MemberHomeRequest']) => {
      ensureOk(await api.PUT('/api/me/home', { body: { aptSeq, areaGroup } }))
    },
    // Promise를 돌려주면 다시 받을 때까지 isPending이다. 저장한 뒤 바꾸기 전 집이 잠깐 보이지 않는다
    onSettled: () => queryClient.invalidateQueries({ queryKey: targetsQuery.queryKey }),
  })
}

/** DELETE /api/me/home. 저장한 집이 없어도 204 */
export function useDeleteHome() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['me', 'home', 'delete'],
    mutationFn: async () => {
      ensureOk(await api.DELETE('/api/me/home'))
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: targetsQuery.queryKey }),
  })
}
