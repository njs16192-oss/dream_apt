import { Component, type ReactNode } from 'react'

type Props = { fallback: ReactNode; children: ReactNode }

/**
 * 안쪽을 그리다 난 오류를 가두고 대신 fallback을 보여준다. 없으면 한 곳의 오류로 화면 전체가 사라진다.
 * 오류를 가두는 기능은 React가 클래스 컴포넌트로만 제공한다.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
