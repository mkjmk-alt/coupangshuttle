import type { Metadata } from 'next';
import Link from 'next/link';
import CookieSettingsButton from '@/components/CookieSettingsButton';
import styles from '@/components/PolicyContents.module.css';
import { PolicyContents } from '@/components/PolicyContents';

export const metadata: Metadata = {
  title: '개인정보처리방침 | 물류센터 셔틀맵',
  description: '물류센터 셔틀맵이 실제로 처리하는 정보와 이용자 권리를 안내합니다.',
  alternates: { canonical: '/privacy' },
};

const externalLinkClass =
  'font-semibold text-indigo-600 underline decoration-indigo-200 underline-offset-4 hover:text-indigo-800';

const processedInformation = [
  {
    category: '웹 접속·보안',
    information: 'IP 주소, 요청 일시와 URL, 요청 헤더, 브라우저·기기 정보, 오류 및 보안 이벤트',
    purpose: '페이지 전송, 장애 대응, 비정상 접근 및 보안 위협 탐지',
  },
  {
    category: '지도 표시',
    information: '지도 API 요청 과정의 IP 주소, 브라우저·기기 및 요청 정보',
    purpose: '카카오 지도 또는 OpenStreetMap 지도, 정류장 핀 및 노선 시각화 제공',
  },
  {
    category: '선택적 길찾기',
    information: '정류장 이름과 좌표 또는 검색할 주소, 이용자가 출발지로 선택한 경우에만 기기의 현재 위치',
    purpose: '이용자가 선택한 카카오맵, 네이버 지도 앱 또는 Google 지도에서 경로 탐색이나 정류장 검색',
  },
  {
    category: '선택적 이용 통계',
    information: '방문·재방문 구분, 방문 시작 시간대, 기기 유형, 유입 경로와 홍보 링크 유형, 사이트 주소별 지도 표시 성공·지연·오류, 화면 조회, 센터 코드·근무조·공개 노선명, 검색 유형별 결과 유무와 재시도·노선 확인·자료 로딩 오류, 저장·길찾기·링크 복사, 비교 시작과 결과 조회, 센터 상세부터 제휴 클릭까지의 이용 단계, 제휴 상품 전체 보기, 추천·전체 목록별 상품 노출과 최초·반복 클릭, 광고 표시 상태, 센터별 쿠폰 열람과 선택 설문 응답 건수',
    purpose: '이용 통계에 동의한 경우에만 최근 이용량, 시간대별 방문과 인기 노선, 검색·추천 성과를 건수로 집계',
  },
  {
    category: '광고',
    information: '광고 쿠키·식별자, IP 주소, 브라우저·기기 정보, 광고 조회·상호작용 기록',
    purpose: '이용자가 광고 쿠키에 동의한 경우에만 Google AdSense 로드, 광고 제공 및 성과 측정',
  },
  {
    category: '문의·제보',
    information: '이용자가 카카오톡 또는 이메일로 직접 보낸 계정·이메일 정보, 메시지, 첨부파일',
    purpose: '문의 답변, 오류 확인, 노선·정류장 데이터 검토 및 분쟁 대응',
  },
];

const contents = [
  ['privacy-information', '처리하는 정보와 이용 목적'],
  ['privacy-storage', '브라우저 저장공간과 쿠키'],
  ['privacy-providers', '외부 서비스와 국외 이전'],
  ['privacy-retention', '보유기간과 파기'],
  ['privacy-sharing', '제3자 제공과 변경 로그'],
  ['privacy-rights', '이용자 권리'],
  ['privacy-safety', '안전성 확보조치'],
  ['privacy-contact', '개인정보 보호 문의'],
  ['privacy-changes', '방침의 변경'],
] as const;

export default function PrivacyPolicy() {
  return (
    <main className={`policy-page legal-page ${styles.legalPage}`}>
      <header>
        <h1>개인정보처리방침</h1>
        <p>물류센터 셔틀맵(이하 &quot;서비스&quot;) · 개정일 <time dateTime="2026-12-23">2026년 12월 23일</time></p>
        <nav aria-label="개인정보 바로가기" className={styles.quickLinks}>
          <a href="#privacy-information">처리하는 정보</a>
          <CookieSettingsButton />
          <a href="#privacy-contact">개인정보 문의</a>
        </nav>
      </header>

      <PolicyContents items={contents} sidebar />

      <div className="policy-copy policy-sections">
        <div className="policy-summary rounded-2xl border p-6">
          <p className="font-bold text-slate-900">먼저 확인해 주세요</p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-700">
            <li>서비스는 공개 웹사이트이며 회원가입과 일반 이용자 로그인 기능이 없습니다.</li>
            <li>이름, 전화번호, 비밀번호, 사용자 프로필을 회원정보로 수집하지 않습니다.</li>
            <li>웹에서는 길찾기의 ‘현재 위치를 출발지로 사용’을 누를 때만 위치 권한을 요청합니다. 거부해도 지도에서 출발지를 직접 정할 수 있습니다.</li>
            <li>현재 위치는 셔틀맵 서버에 보내거나 저장하지 않습니다. 현재 위치를 사용한 상태에서 외부 지도를 선택하면 해당 지도에 출발지와 도착지를 전달합니다. 이후 위치 처리와 기록 관리는 선택한 지도 서비스의 정책과 기기 설정에 따릅니다.</li>
          </ul>
        </div>

        <section id="privacy-information">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            1. 처리하는 정보와 이용 목적
          </h2>
          <dl className="policy-data-list">
            {processedInformation.map(({ category, information, purpose }) => (
              <div key={category}>
                <dt>{category}</dt>
                <dd>
                  <dl>
                    <div><dt>처리될 수 있는 항목</dt><dd>{information}</dd></div>
                    <div><dt>목적</dt><dd>{purpose}</dd></div>
                  </dl>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-slate-600">
            운영자는 공개 웹페이지에 문의 입력 폼을 두지 않습니다. 문의할 때 주민등록번호, 계좌번호,
            건강정보 등 민감하거나 불필요한 개인정보를 보내지 마세요.
          </p>
        </section>

        <section id="privacy-storage">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            2. 브라우저 저장공간과 쿠키
          </h2>
          <ul className="list-disc space-y-3 pl-5">
            <li>
              <b>이용 통계 및 노선 비교</b> 통계에 동의하면 마지막 페이지 조회 시각을 브라우저에 저장해
              30분 단위의 방문과 최근 30일 내 재방문을 구분합니다. 마지막 조회 시각이나 고유 방문자 ID를 통계로 전송하지 않습니다.
              유입 경로는 구글·네이버·기타 검색·직접 또는 출처 미확인·기타 외부로 구분합니다.
              각 탭에 유입 유형, 홍보 링크 구분(단체 채팅방·블로그·QR 코드)과 마지막 활동 시각, 센터 상세부터 제휴 클릭까지 도달한 단계, 노선 조회 뒤 저장·길찾기·링크 복사를 했는지 임시 저장합니다.
              30분 동안 활동이 없거나 한국 날짜가 바뀌면 새 방문으로 집계합니다. 원본 유입 주소와 검색어는 통계에 기록하지 않습니다.
              노선 순위에는 시간표에 있는 센터·근무조·노선만 사용합니다. 검색 재시도와 이후 노선 확인 여부는 건수로 집계하며 현재 위치와 길찾기 출발지·목적지는 통계에 넣지 않습니다.
              지도는 사이트별로 초기 표시와 대체 지도 전환 상태만 집계하고 키·좌표·오류 원문은 기록하지 않습니다.
              서버에서 방문 시작 시각을 한국 시간대별로 묶고 요청 헤더로 기기 유형을 추정합니다. 헤더 원문은 이용 통계에 저장하지 않습니다.
              통계를 거부하거나 제휴 링크를 열지 않아도 노선을 무료로 비교할 수 있습니다.
              알림 설문에 참여하면 중복 응답을 줄이기 위해 기기에는 참여 여부만 저장합니다. 서버에서는 선택지별 건수를 합산합니다.
            </li>
            <li>
              <b>내 탑승지</b> 고정한 한 곳의 센터 코드, 근무조, 노선과 공개 정류장명·주소는 현재 브라우저에만 저장합니다.
              홈에서 고정을 해제하거나 사이트 데이터를 지우면 삭제됩니다. 저장한 노선 파일에는 포함되지 않습니다.
            </li>
            <li>
              <b>저장한 노선</b> 센터 정보와 근무조, 노선명, 변경 이력 확인 기준이 현재 브라우저에 저장됩니다.
              내보내기 파일에는 센터 코드, 근무조, 노선명만 담깁니다. 파일은 기기에서 읽으며 서버에 올리지 않습니다.
              정류장으로 센터를 찾을 때도 검색어는 기기 안에서만 처리합니다. 저장 목록에서 삭제하거나 브라우저의 사이트 데이터를 지우면 삭제됩니다.
            </li>
            <li>
              <b>저장 노선 변경 알림</b> 알림 설정과 확인 기준은 기기에 보관합니다. 공개 변경 이력을 받아
              기기 안에서 저장 노선과 대조하며 알림 신청 목록을 서버에 전송하지 않습니다.
              기기 알림을 따로 허용하면 알림 중복 방지를 위해 최근 전송한 변경 이력 번호를 최대 100개까지 기기에 보관합니다.
              노선별로 알림을 끌 수 있으며 기기 알림 기록은 사이트 데이터를 지우면 삭제됩니다.
            </li>
            <li>
              <b>광고·통계 설정</b> 광고 쿠키와 이용 통계에 각각 동의했는지 브라우저에 저장합니다.
              브라우저 데이터를 삭제하거나 화면 하단의 &quot;광고·통계 설정&quot;에서 언제든지
              변경할 수 있습니다.
            </li>
            <li>
              <b>광고 쿠키</b> 동의 전에는 Google AdSense 스크립트를 불러오지 않습니다. 동의 후
              Google이 쿠키 또는 유사 기술을 이용할 수 있으며, 거부해도 셔틀 노선 검색과 지도 열람은
              계속 이용할 수 있습니다.
            </li>
          </ul>
        </section>

        <section id="privacy-providers">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            3. 외부 서비스, 처리위탁 및 국외 이전
          </h2>
          <p className="mb-4">
            서비스 운영에 필요한 범위에서 아래 사업자의 시스템을 이용합니다. 네트워크 요청은 각
            사업자의 국내외 인프라로 전송될 수 있습니다.
          </p>
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 p-5">
              <p className="font-bold">Cloudflare, Inc. · 웹 호스팅, 전송·보안 및 D1 저장</p>
              <p className="mt-2 text-slate-600">
                IP 주소, 요청 헤더, 접속·보안 로그가 접속 시 자동 전송될 수 있습니다. 운영자는
                Cloudflare가 자동 처리한 로그를 별도 회원정보로 결합하지 않습니다. 셔틀 자료 검토에 쓰는
                센터·노선·정류장 식별정보, 오류 유형과 검토 시각을 D1에 저장합니다.
                이용 통계에 동의한 경우 D1에 날짜·항목별 건수와 최근 이용량을 위한 분 단위 합계를 저장합니다. 통계에 IP 주소, 방문자 ID, 정류장명, 검색어나 URL을 기록하지 않습니다. 그 밖의 자동 처리 정보의
                보유 및 삭제는 서비스 설정과 Cloudflare 정책에 따릅니다.
              </p>
              <a
                className={externalLinkClass}
                href="https://www.cloudflare.com/privacypolicy/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Cloudflare 개인정보처리방침
              </a>
            </div>
            <div className="rounded-xl border border-slate-200 p-5">
              <p className="font-bold">Google LLC · 광고 제공 및 성과 측정</p>
              <p className="mt-2 text-slate-600">
                광고 동의 후 쿠키·식별자, IP 주소, 브라우저·기기 및 광고 상호작용 정보가 미국 등
                Google의 글로벌 인프라 운영 국가로 네트워크를 통해 전송될 수 있습니다. 보유 및 삭제는
                이용자 설정과 Google 정책에 따릅니다.
              </p>
              <a
                className={externalLinkClass}
                href="https://policies.google.com/privacy?hl=ko"
                target="_blank"
                rel="noopener noreferrer"
              >
                Google 개인정보처리방침
              </a>
            </div>
            <div className="rounded-xl border border-slate-200 p-5">
              <p className="font-bold">쿠팡 · 제휴 상품</p>
              <p className="mt-2 text-slate-600">
                출근 준비물 링크를 누르면 쿠팡으로 이동합니다. 쿠팡은 자체 정책에 따라 제휴 경로와 구매 실적을 처리하며,
                운영자는 적립 대상 구매에 따른 수수료를 받습니다. 사이트에서 구매자 정보는 수집하지 않습니다.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-5">
              <p className="font-bold">Kakao Corp. · 지도 API 및 외부 문의 채널</p>
              <p className="mt-2 text-slate-600">
                지도 호출 시 IP 주소와 요청·기기 정보가 처리될 수 있습니다. 카카오톡 채널로 문의하면
                이용자가 카카오에 제공한 계정 정보와 대화 내용은 카카오 정책의 적용을 받습니다.
              </p>
              <a
                className={externalLinkClass}
                href="https://www.kakao.com/policy/privacy?lang=ko"
                target="_blank"
                rel="noopener noreferrer"
              >
                카카오 개인정보처리방침
              </a>
            </div>
            <div className="rounded-xl border border-slate-200 p-5">
              <p className="font-bold">OpenStreetMap Foundation · 지도 이미지</p>
              <p className="mt-2 text-slate-600">
                카카오 지도 연결이 설정되지 않았거나 불러오지 못하면 OpenStreetMap 지도를 표시합니다.
                이때 지도 이미지 서버에 IP 주소, 브라우저 정보 및 표시할 영역의 지도 이미지 주소가 전달됩니다.
              </p>
              <a className={externalLinkClass} href="https://osmfoundation.org/wiki/Privacy_Policy"
                target="_blank" rel="noopener noreferrer">OpenStreetMap 개인정보처리방침</a>
            </div>
          </div>
          <p className="mt-4 text-slate-600">
            이용자는 광고 쿠키 동의를 거부하여 Google 광고 관련 전송을 막을 수 있습니다. 다만
            Cloudflare의 페이지 전송·보안 처리와 카카오 또는 OpenStreetMap 지도 요청은 핵심 서비스 제공에 필요하므로 이를
            차단하면 일부 또는 전체 기능이 정상 작동하지 않을 수 있습니다.
          </p>
          <p className="mt-4 text-slate-600">
            Google AdSense 사이트 등록, 소유권 확인, 개인정보 보호 및 메시지(CMP) 설정과 광고 게재
            검토는 운영자의 Google 계정에서 별도로 관리합니다. 이 페이지는 이 사이트가 이용자에게
            안내하는 처리 기준이며, Google 계정의 설정 완료나 광고 승인 결과를 보장하지 않습니다.
          </p>
        </section>

        <section id="privacy-retention">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            4. 보유기간과 파기
          </h2>
          <ul className="list-disc space-y-3 pl-5">
            <li>
              운영자는 일반 이용자의 회원 데이터베이스를 만들거나 웹 접속 로그를 별도로 내려받아
              장기 보관하지 않습니다.
            </li>
            <li>
              카카오톡·이메일 문의 내용은 처리 완료 후 최대 1년 이내 삭제하는 것을 원칙으로 합니다.
              다만 진행 중인 분쟁 또는 법령상 보존 의무가 있으면 해당 목적과 기간에 한해 보관할 수
              있습니다.
            </li>
            <li>
              통계 동의를 철회하면 현재 탭의 유입 정보와 기기의 마지막 조회 시각, 설문 참여 표시를 지우고 추가 집계를 중단합니다. 이미 합산한 일별 건수는
              개별 이용자와 연결되지 않으며 서비스 운영 기간 동안 보관합니다. 실시간 통계는 5개의 분별 합계를 순환하여 덮어쓰며 최근 5분에 해당하는 건수만 표시합니다.
            </li>
            <li>
              이용자는 브라우저 설정에서 기기에 저장된 사이트 데이터를 직접 삭제할 수 있습니다.
            </li>
            <li>
              셔틀 자료 검토 기록은 해당 항목을 다시 검토하도록 되돌리거나 운영상 정리할 때 D1에서 삭제합니다.
            </li>
            <li>
              외부 사업자가 자동 처리하는 정보는 각 사업자의 보유 정책과 이용자 설정에 따라
              삭제됩니다.
            </li>
          </ul>
        </section>

        <section id="privacy-sharing">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            5. 제3자 제공과 셔틀 데이터 변경 로그
          </h2>
          <p>
            운영자는 이용자의 개인정보를 판매하지 않으며, 법령에 근거한 요구가 있는 경우를 제외하고
            외부에 임의로 제공하지 않습니다. 셔틀 데이터 변경 로그에는 센터·노선·정류장의 변경
            전후 값과 처리 시각이 기록되며, 이용자의 이름·연락처나 인증 정보는 기록하지
            않습니다. 자세한 기준은{' '}
            <Link href="/operations" className={externalLinkClass}>
              운영 및 데이터 정책
            </Link>
            에서 확인할 수 있습니다.
          </p>
        </section>

        <section id="privacy-rights">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            6. 이용자의 권리와 행사 방법
          </h2>
          <ul className="list-disc space-y-3 pl-5">
            <li>
              이용자는 본인 정보의 처리 여부 확인, 열람, 정정·삭제, 처리정지 또는 동의 철회를 요청할
              수 있습니다.
            </li>
            <li>
              광고와 통계 동의는 화면 하단의 &quot;광고·통계 설정&quot;에서 즉시 변경할 수 있습니다.
              브라우저 설정에서도 쿠키와 사이트 데이터를 삭제하거나 차단할 수 있습니다.
            </li>
            <li>
              권리 행사는 아래 이메일 또는 카카오톡 채널로 요청할 수 있습니다. 요청자 본인 확인이
              필요한 경우 해당 요청 처리에 필요한 최소한의 정보만 추가로 확인할 수 있습니다.
            </li>
          </ul>
        </section>

        <section id="privacy-safety">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            7. 안전성 확보조치
          </h2>
          <ul className="list-disc space-y-3 pl-5">
            <li>HTTPS 암호화 통신과 Cloudflare의 전송·보안 기능을 사용합니다.</li>
            <li>관리 권한과 운영 데이터 접근 범위를 필요한 수준으로 제한합니다.</li>
          </ul>
        </section>

        <section id="privacy-contact">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            8. 개인정보 보호 문의
          </h2>
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-6">
            <p>
              <b>개인정보 보호 업무 담당:</b> 물류센터 셔틀맵 운영자
            </p>
            <p>
              <b>이메일:</b>{' '}
              <a className={externalLinkClass} href="mailto:mkjmk3114@nate.com">
                mkjmk3114@nate.com
              </a>
            </p>
            <p>
              <b>카카오톡 채널:</b>{' '}
              <a
                className={externalLinkClass}
                href="http://pf.kakao.com/_FGhlX/chat"
                target="_blank"
                rel="noopener noreferrer"
              >
                1:1 채팅 열기
              </a>
            </p>
            <p>
              <b>문의 안내:</b>{' '}
              <Link className={externalLinkClass} href="/contact">
                문의 및 데이터 제보 페이지
              </Link>
            </p>
          </div>
          <p className="mt-4 text-slate-600">
            개인정보 침해에 관한 별도 상담이 필요한 경우{' '}
            <a
              className={externalLinkClass}
              href="https://www.privacy.go.kr/"
              target="_blank"
              rel="noopener noreferrer"
            >
              개인정보 포털
            </a>
            을 이용할 수 있습니다.
          </p>
        </section>

        <section id="privacy-changes">
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-xl font-bold">
            9. 방침의 변경
          </h2>
          <p>
            법령, 서비스 기능 또는 외부 연동 사업자가 변경되면 이 방침을 수정할 수 있습니다. 중요한
            변경은 적용 전에 서비스 화면에서 알리며, 최신 시행일과 내용을 이 페이지에 공개합니다.
          </p>
        </section>

        <div className="border-t border-slate-200 pt-8">
          <p className="font-bold text-slate-900">부칙</p>
          <p className="mt-2 text-sm text-slate-500">공고일 및 시행일: 2026년 12월 19일</p>
        </div>

        <div className="flex flex-wrap gap-6 border-t border-slate-100 pt-8">
          <Link href="/" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            홈페이지 메인
          </Link>
          <Link href="/terms" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            서비스 이용약관
          </Link>
          <Link href="/operations" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            운영 및 데이터 정책
          </Link>
        </div>
      </div>
    </main>
  );
}
