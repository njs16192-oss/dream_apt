import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/** 이 문서를 배포하는 날. 내용을 바꾸면 같이 바꾸고, 바꾸기 전 날짜와 바뀐 내용을 CHANGES 맨 위에 더한다 */
const EFFECTIVE_DATE = '2027년 1월 2일'

/** 변경 이력. 최근 것부터. 기존 회원이 무엇이 바뀌었는지 알 수 있게 남긴다 */
const CHANGES = [
  {
    date: '2027년 1월 2일',
    previousDate: '2026년 12월 31일',
    summary: '보관하는 정보에 내 집·목표 면적 추가',
  },
]

const CONTACT_EMAIL = 'project408seoul@gmail.com'
const ORACLE_INQUIRY_URL = 'https://www.oracle.com/legal/data-privacy-inquiry-form/'

/**
 * 개인정보 처리방침. 로그인 없이 열린다.
 * 실제 동작을 적은 문서다. 보관 항목(V11~V15, V18), 쿠키, 횟수 제한(AuthRateLimiter), 접속 로그(frontend/nginx.conf),
 * 백업 보관 기간(infra/k8s/backup.yaml, docs/deploy.md), 지도 타일 주소(MapView)를 바꾸면 여기도 고친다.
 */
export function PrivacyPage() {
  useDocumentTitle('개인정보 처리방침')

  return (
    <article className="mx-auto max-w-2xl space-y-8 leading-relaxed text-slate-700">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">개인정보 처리방침</h1>
        <p className="mt-2 text-sm text-slate-500">시행일: {EFFECTIVE_DATE}</p>
      </header>

      <Section title="보관하는 정보">
        <ul className="list-disc space-y-1 pl-5">
          <li>이메일</li>
          <li>비밀번호 (BCrypt 해시로 바꿔 저장하며, 원문은 저장하지 않습니다)</li>
          <li>내 집 (단지와 면적)</li>
          <li>관심단지와 목표 면적</li>
          <li>알림</li>
          <li>가입 시각</li>
          <li>로그인 세션</li>
        </ul>
        <p>
          갈아타기 시뮬레이터에 입력한 현금, 대출, 집 가격은 계산에만 쓰고 보관하지 않습니다.
        </p>
      </Section>

      <Section title="쓰는 곳">
        <p>로그인, 관심단지, 신고가 알림, 내 집과 목표 단지의 가격 비교에 씁니다. 광고나 분석에는 쓰지 않습니다.</p>
      </Section>

      <Section title="만 14세 미만">
        <p>만 14세 미만은 가입할 수 없습니다.</p>
      </Section>

      <Section title="쿠키">
        <ul className="list-disc space-y-1 pl-5">
          <li>SESSION: 로그인 유지</li>
          <li>XSRF-TOKEN: 요청 위조 방지</li>
        </ul>
        <p>브라우저 설정에서 쿠키를 막을 수 있습니다. 막으면 로그인할 수 없습니다.</p>
      </Section>

      <Section title="접속 IP">
        <p>
          로그인·가입·탈퇴 시도 횟수를 제한하는 데 씁니다. 서버 메모리에만 두고, 마지막 시도 후 약 1시간이 지나면 더
          쓰지 않습니다.
        </p>
      </Section>

      <Section title="접속 기록">
        <p>
          웹 서버 접속 기록에는 요청한 시각과 방식, 요청한 주소의 경로, 응답 결과와 크기, 브라우저 종류가 남습니다. 접속
          IP와 이메일은 남기지 않습니다.
        </p>
      </Section>

      <Section title="지도">
        <p>
          첫 화면처럼 지도가 있는 화면을 열면 브라우저가 OpenStreetMap에서 지도 그림을 직접 받습니다. 이때 접속 IP가
          OpenStreetMap에 전달됩니다.
        </p>
      </Section>

      <Section title="제3자 제공">
        <p>보관하는 정보를 제3자에게 제공하지 않습니다.</p>
      </Section>

      <Section title="국외 보관">
        <p>
          서비스 운영에 쓰는 서버를 Oracle에 맡기고 있고(처리위탁), 서버가 일본에 있어 정보가 국외에 보관됩니다.
        </p>
        <table className="w-full border-collapse text-left text-sm">
          <tbody>
            <Row label="항목">위 "보관하는 정보" 전부와 접속 IP(메모리에만), 접속 기록</Row>
            <Row label="국가">일본 (오사카)</Row>
            <Row label="시기와 방법">가입하고 이용할 때 네트워크로 전송</Row>
            <Row label="보관하는 곳">
              Oracle (Oracle Cloud Infrastructure). 국내 대리인: 한국오라클 유한회사
            </Row>
            <Row label="보관하는 곳의 연락처">
              <a
                href={ORACLE_INQUIRY_URL}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-blue-700 underline underline-offset-2"
              >
                Oracle 개인정보 문의 양식 (새 탭)
              </a>
              , 국내 대리인 <span className="break-all">privacy_kr_grp@oracle.com</span> / 02-2194-8000
            </Row>
            <Row label="목적">서버 운영</Row>
            <Row label="기간">
              탈퇴할 때까지. 서버 백업에는 탈퇴 후 최대 8일. 접속 IP는 마지막 시도 후 약 1시간, 접속 기록은 서버에서
              로그가 교체될 때까지
            </Row>
            <Row label="거부 방법">가입하지 않거나 탈퇴하면 됩니다. 이때 회원 기능은 쓸 수 없습니다</Row>
          </tbody>
        </table>
      </Section>

      <Section title="지우는 때와 방법">
        <ul className="list-disc space-y-1 pl-5">
          <li>탈퇴하면 데이터베이스에서 바로 삭제합니다.</li>
          <li>로그인 세션은 로그아웃하거나, 마지막 이용 후 7일이 지나면 삭제합니다.</li>
          <li>
            백업에는 기간이 지나 파일을 삭제할 때까지 남습니다. 서버 백업에는 최대 8일, 운영자가 따로 보관한 백업에는
            최대 60일입니다.
          </li>
        </ul>
      </Section>

      <Section title="이용자의 권리">
        <p>
          자신의 정보를 열람·정정·삭제하거나 처리를 멈추도록 요구할 수 있습니다. 삭제는{' '}
          <Link to="/account" className="font-medium text-blue-700 underline underline-offset-2">
            내 계정
          </Link>
          에서 직접 할 수 있고, 나머지는 아래 메일로 요청해 주세요.
        </p>
      </Section>

      <Section title="안전 조치">
        <ul className="list-disc space-y-1 pl-5">
          <li>비밀번호를 해시로 바꿔 저장</li>
          <li>HTTPS로 전송</li>
          <li>로그인 횟수 제한</li>
          <li>관리 화면의 외부 접속 차단</li>
        </ul>
      </Section>

      <Section title="개인정보 보호 담당과 문의">
        <p>
          Dream APT 운영자 (
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-blue-700 underline underline-offset-2">
            {CONTACT_EMAIL}
          </a>
          )
        </p>
      </Section>

      <Section title="바뀔 때">
        <p>이 내용이 바뀌면 이 페이지에서 알립니다.</p>
        <ul className="list-disc space-y-1 pl-5">
          {CHANGES.map((change) => (
            <li key={change.date}>
              {change.date}: {change.summary} (이전 시행일: {change.previousDate})
            </li>
          ))}
        </ul>
      </Section>
    </article>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr className="border-y border-slate-200 align-top">
      <th scope="row" className="w-32 py-2 pr-3 font-medium text-slate-900">
        {label}
      </th>
      <td className="py-2">{children}</td>
    </tr>
  )
}
