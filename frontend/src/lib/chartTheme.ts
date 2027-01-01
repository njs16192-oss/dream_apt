/**
 * 차트 색. dataviz 기본 팔레트의 categorical slot 1·2 (라이트 모드).
 * validate_palette.js "#2a78d6,#eb6834" --mode light --surface #ffffff → 전 항목 통과 (CVD ΔE 24.7, 정상 시각 ΔE 33.6)
 * 앱이 라이트 전용이라 다크 단계는 아직 없다.
 */
export const CHART = {
  /** 가격선, 일반 거래 막대 */
  primary: '#2a78d6',
  /** 일괄 거래 막대 */
  bulk: '#eb6834',
  /** 시뮬레이터의 지금 집, 목표 집. 위와 같은 검증된 두 색이다 */
  from: '#2a78d6',
  to: '#eb6834',
  /** 두 집의 가격 차이. 어느 집의 색도 아닌 무채색. 커지고 작아짐은 색이 아니라 막대의 방향으로 읽는다 */
  gap: '#64748b',
  /** 집계 중 표시: 같은 색을 흐리게 */
  provisionalOpacity: 0.45,
  surface: '#ffffff',
  grid: '#e1e0d9',
  axis: '#c3c2b7',
  axisText: '#898781',
} as const
