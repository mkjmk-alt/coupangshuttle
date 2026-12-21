import type { Metadata } from 'next';
import Link from 'next/link';
import { PolicyContents } from '@/components/PolicyContents';
import { DataFreshnessLabel } from '@/components/DataFreshness';
import { readDataMetadata } from '@/utils/centerDirectory';

export const metadata: Metadata = {
  title: '운영 및 데이터 정책 | 물류센터 셔틀맵',
  description: '셔틀 데이터 출처, 업데이트 시각, 변경 로그와 오류 제보 처리 기준입니다.',
  alternates: { canonical: '/operations' },
};

const items = [
  {
    title: '전체 자동 배포',
    badge: '작업당 로그 1건',
    body: '전체 센터 데이터를 병합한 시각과 변경된 센터·노선·정류장 수를 기록합니다. 같은 노선에서 정류장 이름과 주소가 일치하고 시각을 비교할 수 있으면 이전 시각과 새 시각도 남깁니다.',
  },
  {
    title: '수동 변경',
    badge: '정류장별 전·후 기록',
    body: '운영자가 정류장 정보를 보정하면 추가·수정·삭제 구분, 변경 필드, 변경 전 데이터와 변경 후 데이터를 작업 로그에 기록합니다.',
  },
  {
    title: '로그 보관 범위',
    badge: '최신 100개 작업',
    body: '자동 배포와 수동 저장을 합쳐 최신 100개 작업 로그를 유지합니다. 한 번의 수동 저장에는 최대 500개 정류장 변경을 기록할 수 있으며, 한도를 넘으면 나누어 저장해야 합니다.',
  },
];

const contents = [
  ['operations-data', '데이터 구성과 우선순위'],
  ['operations-dates', '업데이트 날짜와 시간'],
  ['operations-logs', '변경 로그 기록 방식'],
  ['operations-feedback', '오류 제보와 반영 절차'],
  ['operations-contact', '문의 채널'],
  ['operations-sources', '데이터 출처와 검수 기준'],
  ['operations-discrepancies', '정보가 다를 때의 처리'],
] as const;

export default function OperationsPolicy() {
  const metadata = readDataMetadata();

  return (
    <main className="policy-page operations-page plain-content-page mx-auto max-w-5xl px-6 py-12 text-slate-800 md:py-20">
      <header>
        <h1>운영 및 데이터 정책</h1>
        <dl className="grid gap-3">
          <div>
            <dt className="text-sm font-bold text-[var(--muted)]">원본 조회 시작</dt>
            <dd className="font-bold">{metadata.sourceStartedAt ? `${metadata.sourceStartedAt} (한국시간)` : '기록 없음'}</dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-[var(--muted)]">마지막 갱신 시각</dt>
            <dd className="font-bold">{metadata.lastUpdated ? `${metadata.lastUpdated} (한국시간)` : '확인되지 않음'}</dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-[var(--muted)]">자료 출처</dt>
            <dd>센터별 공개 추출 자료와 공식 공지를 대조해 확인한 현장 제보</dd>
          </div>
        </dl>
        <nav aria-label="운영 정보 바로가기" className="contact-resource-links">
          <Link href="/updates">데이터 변경 이력</Link>
          <a href="#operations-sources">출처·검수 기준</a>
          <Link href="/contact">오류 제보하기</Link>
        </nav>
      </header>

      <PolicyContents items={contents} />

      <div className="policy-copy policy-sections">
        <section className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-6">
          <h2 className="text-lg font-bold text-slate-900">운영 원칙</h2>
          <p className="mt-2 text-slate-700">
            셔틀 정보를 가능한 최신 상태로 유지하고, 자동 배포와 운영자의 수동 보정을 구분해
            기록합니다. 다만 이 사이트는 비공식 참고 자료이므로 실제 탑승 전 소속 센터의 공식 공지를
            최종 확인해야 합니다.
          </p>
        </section>

        <section className="rounded-2xl border border-amber-100 bg-amber-50/70 p-6">
          <h2 className="text-lg font-bold text-slate-900">현재 데이터 상태</h2>
          <p className="mt-2 text-slate-700"><DataFreshnessLabel reviewedAt={metadata.sourceStartedAt ?? ''} /></p>
          <p className="mt-2 text-slate-700">
            자동 검사는 주소·정류장명·좌표·시간 순서를 확인하지만 현장 운행을 대신 검증하지는 않습니다.
            센터별 요약은 <Link href="/centers" className="font-bold text-indigo-700 underline">센터 안내</Link>에서,
            공개 변경 범위는 <Link href="/updates" className="font-bold text-indigo-700 underline">데이터 변경 이력</Link>에서
            확인할 수 있습니다.
          </p>
          <p className="mt-2 text-slate-700">
            퇴근 전용 노선에서 모든 시각이 자정이거나 자정부터 1분 간격으로 적혀 있으면 미확인으로 표시합니다.
            센터부터 모든 정류장이 1분 간격이고 직선거리 20km 이상인 구간이 있으면 센터 출발 원문만
            참고용으로 표시합니다. 이런 시각은 노선 비교와 시각 변경 이력에서 제외합니다.
          </p>
        </section>

        <section id="operations-data">
          <h2 className="mb-5 border-b border-slate-200 pb-2 text-xl font-bold">
            1. 데이터 구성과 우선순위
          </h2>
          <ol className="list-decimal space-y-3 pl-5">
            <li>운영자가 확보한 전체 센터 추출 데이터를 자동 배포의 기본 자료로 사용합니다.</li>
            <li>
              운영자는 현장 정보와 대조해 정류장명·주소·좌표·운행 시각을 보정할 수 있습니다.
            </li>
            <li>
              이후 전체 데이터가 다시 배포될 때 공식 추출본 자체가 변경된 항목은 새 추출본을 우선하고,
              공식 자료가 바뀌지 않은 항목에는 기존 수동 보정을 유지합니다.
            </li>
            <li>소속 센터의 최신 공식 공지와 현장 안내는 사이트 데이터보다 항상 우선합니다.</li>
          </ol>
        </section>

        <section id="operations-dates">
          <h2 className="mb-5 border-b border-slate-200 pb-2 text-xl font-bold">
            2. 업데이트 날짜와 시간의 의미
          </h2>
          <p className="mb-4 text-slate-600">
            원본 조회 시작은 전체 센터 수집 작업의 폴더 이름에 기록된 시작 시각입니다.
            각 센터의 조회 완료 시각과 다를 수 있습니다. 새로 조회를 완료하면 내용이 같아도 조회 시각을 갱신합니다.
            같은 추출본을 다시 사용하거나 수동으로 보정해도 원본 조회 시각은 유지됩니다.
          </p>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-indigo-100 p-6">
              <p className="font-bold text-indigo-700">자동 배포 자료 생성 · {metadata.lastAutoDeploy || '기록 없음'}</p>
              <p className="mt-2 text-slate-600">
                전체 자료를 병합해 배포용 파일을 저장한 한국시간입니다. 실제 홈페이지 반영까지 시간이 더 걸릴 수 있습니다.
              </p>
            </div>
            <div className="rounded-2xl border border-amber-100 p-6">
              <p className="font-bold text-amber-700">수동 변경 · {metadata.lastManualChange || '기록 없음'}</p>
              <p className="mt-2 text-slate-600">
                운영자가 보정한 내용이 데이터에 반영된 한국시간(KST)입니다.
              </p>
            </div>
          </div>
          <p className="mt-4 text-slate-600">
            홈페이지의 데이터 최종 업데이트는 전체 자료 병합과 수동 변경 중 마지막으로 반영한 작업의 시각입니다.
            자료가 오래됐는지는 원본 조회 시작을 기준으로 판단합니다.
          </p>
        </section>

        <section id="operations-logs">
          <h2 className="mb-5 border-b border-slate-200 pb-2 text-xl font-bold">
            3. 변경 로그 기록 방식
          </h2>
          <div className="grid gap-5">
            {items.map((item) => (
              <article key={item.title} className="rounded-2xl border border-slate-200 p-6">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-lg font-bold text-slate-900">{item.title}</h3>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-600">
                    {item.badge}
                  </span>
                </div>
                <p className="mt-3 text-slate-600">{item.body}</p>
              </article>
            ))}
          </div>
          <p className="mt-4 text-slate-600">
            공개 화면에는 최근 30개 작업을 요약합니다. 정류장별 시각 비교는 작업당 최대 500건이며,
            기록 용량에 따라 더 적을 수 있습니다. 변경 로그에는 이용자의 이름이나 연락처, 인증 정보를 기록하지 않습니다.
          </p>
        </section>

        <section id="operations-feedback">
          <h2 className="mb-5 border-b border-slate-200 pb-2 text-xl font-bold">
            4. 오류 제보와 반영 절차
          </h2>
          <ol className="list-decimal space-y-3 pl-5">
            <li>
              이용자가 센터명, 근무조, 노선명, 정류장명, 변경 내용과 근거 자료를 카카오톡 또는
              이메일로 제보합니다.
            </li>
            <li>운영자가 공식 공지, 기존 데이터 및 제보 내용을 비교해 확인합니다.</li>
            <li>확인된 변경은 수동 보정하거나 다음 전체 자동 배포에 반영합니다.</li>
            <li>
              안전이나 실제 탑승에 중대한 영향을 줄 수 있는 정보는 확인이 끝날 때까지 반영을
              보류하거나 주의 문구를 표시할 수 있습니다.
            </li>
          </ol>
        </section>

        <section id="operations-contact">
          <h2 className="mb-5 border-b border-slate-200 pb-2 text-xl font-bold">
            5. 문의 채널
          </h2>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
            <p>
              카카오톡:{' '}
              <a
                className="font-bold text-indigo-600 underline"
                href="http://pf.kakao.com/_FGhlX/chat"
                target="_blank"
                rel="noopener noreferrer"
              >
                채널 1:1 채팅
              </a>
            </p>
            <p className="mt-2">
              이메일:{' '}
              <a className="font-bold text-indigo-600 underline" href="mailto:mkjmk3114@nate.com">
                mkjmk3114@nate.com
              </a>
            </p>
          </div>
        </section>

        <section id="operations-sources">
          <h2 className="mb-5 border-b border-slate-200 pb-2 text-xl font-bold">
            6. 데이터 출처와 검수 기준
          </h2>
          <p>
            공개된 센터별 추출 자료를 기본 데이터로 사용하고, 운영자가 확인한 현장 정보나 이용자
            제보는 공식 공지·기존 데이터·변경 시점을 비교한 뒤 수동 보정으로 반영합니다. 제보만으로
            확인되지 않은 내용을 즉시 확정하지 않으며, 실제 탑승에 영향을 줄 수 있는 변경은 근거를
            확인할 때까지 주의 문구를 유지할 수 있습니다.
          </p>
          <p className="mt-4">
            홈페이지에 표시되는 최종 업데이트 시각은 공개 데이터가 마지막으로 갱신된 기준입니다.
            해당 시각이 최근이라고 해서 실시간 운행을 보장하는 것은 아니며, 센터의 당일 공지와 현장
            안내가 항상 우선합니다.
          </p>
        </section>

        <section id="operations-discrepancies">
          <h2 className="mb-5 border-b border-slate-200 pb-2 text-xl font-bold">
            7. 정보가 다를 때의 처리
          </h2>
          <ol className="list-decimal space-y-3 pl-5">
            <li>탑승 전에는 소속 센터의 공식 공지와 현장 안내를 먼저 확인합니다.</li>
            <li>사이트와 공식 안내가 다르면 공식 안내를 기준으로 이동하고, 사이트 오류를 제보합니다.</li>
            <li>제보에는 센터명, 근무조, 노선명, 정류장명, 확인 날짜와 변경 근거를 포함합니다.</li>
            <li>운영자는 확인된 내용만 반영하며, 반영 전까지는 불확실한 정보를 사실처럼 표시하지 않습니다.</li>
          </ol>
          <p className="mt-4">
            사이트 운영 방식과 이용 방법을 처음 확인하는 분은 <Link href="/guide">셔틀 이용 가이드</Link>와{' '}
            <Link href="/faq">자주 묻는 질문</Link>을 함께 읽어 주세요.
          </p>
        </section>

        <div className="flex flex-wrap gap-6 border-t border-slate-200 pt-8">
          <Link href="/" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            홈페이지 메인
          </Link>
          <Link href="/guide" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            셔틀 이용 가이드
          </Link>
          <Link href="/faq" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            자주 묻는 질문
          </Link>
          <Link href="/privacy" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            개인정보처리방침
          </Link>
          <Link href="/terms" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            서비스 이용약관
          </Link>
          <Link href="/contact" className="text-sm font-bold text-slate-400 hover:text-slate-900">
            문의 및 데이터 제보
          </Link>
        </div>
      </div>
    </main>
  );
}
