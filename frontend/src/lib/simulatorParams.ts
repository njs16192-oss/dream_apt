/** 금액의 최댓값 (만원, 1,000억). 서버(SimulatorController)와 같다. 넘으면 서버가 400을 준다 */
export const MAX_AMOUNT = 10_000_000

/** 고른 집. 면적이 없거나 잘못 적혔으면 areaGroup이 null이고, 화면이 단지의 대표 면적으로 채운다 */
export type SimulatorHome = { aptSeq: string; areaGroup: number | null }

/** /simulator의 URL 쿼리. 금액은 만원 정수, null은 "입력하지 않음"이다 (0을 입력한 것과 다르다) */
export type SimulatorState = {
  from: SimulatorHome | null
  to: SimulatorHome | null
  /** 직접 입력한 가격. null이면 서버의 예상가를 쓴다 */
  fromPrice: number | null
  toPrice: number | null
  /** 지금 집에 남은 대출 */
  fromLoan: number | null
  cash: number | null
  /** 새 대출 */
  loan: number | null
}

/** 쿼리에 쓰는 집. 서버의 from·to와 같은 형식이다: "11710-8865:85", 면적을 모르면 "11710-8865" */
export function homeParam({ aptSeq, areaGroup }: SimulatorHome): string {
  return areaGroup === null ? aptSeq : `${aptSeq}:${areaGroup}`
}

/** 금액 한 칸 읽기 (만원). 숫자로만 된 min 이상 MAX_AMOUNT 이하의 정수가 아니면 null */
export function parseAmount(text: string | null, min: number): number | null {
  if (text === null || !/^\d+$/.test(text)) return null   // 없거나 숫자만이 아니면 null
  const amount = Number(text)                             // 숫자로 바꿔서 변수에 담기
  if (amount < min || amount > MAX_AMOUNT) return null    // 범위 밖이면 null
  return amount                                           // 정상
}

/** 집 한 칸 읽기: '11710-8865:60' → { aptSeq: '11710-8865', areaGroup: 60 } */
function parseHome(text: string | null): SimulatorHome | null {
  if (text === null) return null
  const parts = text.split(':')                       // Java의 split(":")
  const aptSeq = parts[0]
  const area = parts[1] ?? ''                         // ':'가 없으면 빈 글자
  if (!/^\d{5}-\d+$/.test(aptSeq)) return null        // 단지 ID가 틀리면 집 전체 null
  const areaGroup = /^\d{1,4}$/.test(area) ? Number(area) : null  // 면적만 틀리면 면적만 null
  return { aptSeq, areaGroup }                        // new SimulatorHome(aptSeq, areaGroup)
}

/**
 * /simulator의 URL 쿼리를 읽는다. 주소는 누구나 고칠 수 있으므로, 쓸 수 없는 값은 오류를 내지 않고 null로 읽는다.
 * 면적만 잘못됐으면 단지는 살리고 areaGroup만 null이다.
 */
export function parseSimulatorParams(params: URLSearchParams): SimulatorState {
  return {
    from: parseHome(params.get('from')),              // params.get = 주소의 값, 없으면 null
    to: parseHome(params.get('to')),
    fromPrice: parseAmount(params.get('fromPrice'), 1),  // 가격은 1 이상
    toPrice: parseAmount(params.get('toPrice'), 1),
    fromLoan: parseAmount(params.get('fromLoan'), 0),    // 대출·현금은 0 이상
    cash: parseAmount(params.get('cash'), 0),
    loan: parseAmount(params.get('loan'), 0),
  }
}

/**
 * 집을 바꾼 쿼리. 직접 입력한 그 집의 가격은 지운다: 바꾸기 전 집의 가격이라 그대로 두면 틀린 금액으로 계산한다.
 * 현금·대출 등 나머지는 그대로 둔다.
 */
export function withHome(params: URLSearchParams, side: 'from' | 'to', home: SimulatorHome): URLSearchParams {
  const updated = new URLSearchParams(params)
  updated.set(side, homeParam(home))
  updated.delete(`${side}Price`)
  return updated
}

/**
 * 공유 버튼이 복사할 주소의 경로와 쿼리 ("/simulator?from=…&to=…").
 * params는 지금 주소의 쿼리라 현금·대출이 들어 있을 수 있다.
 * 지울 값이 아니라 **넣을 값만** 고른다: from, to, fromPrice, toPrice. 그래야 개인 금액이 새로 생겨도 새지 않는다 (ADR 013 ⑤).
 */
export function sharePath(params: URLSearchParams): string {
  const state = parseSimulatorParams(params)          // 먼저 읽어서 잘못된 값을 걸러냄
  const query = new URLSearchParams()                 // 빈 쿼리에서 시작해 "넣을 값만" 넣음
  if (state.from) query.set('from', homeParam(state.from))
  if (state.to) query.set('to', homeParam(state.to))
  if (state.fromPrice !== null) query.set('fromPrice', String(state.fromPrice))
  if (state.toPrice !== null) query.set('toPrice', String(state.toPrice))
  const text = query.toString()                       // 'from=...&to=...'
  return text === '' ? '/simulator' : `/simulator?${text}`
}
