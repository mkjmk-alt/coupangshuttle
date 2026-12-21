import ShuttleExplorer from '@/components/ShuttleExplorer';
import ShuttleIcon from '@/components/ShuttleIcon';
import Link from 'next/link';
import { readDataMetadata } from '@/utils/centerDirectory';

export const metadata = {
  title: '쿠팡 물류센터 셔틀 노선·정류장 지도 | 물류센터 셔틀맵',
  description: '쿠팡 물류센터 근무자를 위한 비공식 셔틀 노선 안내입니다. 센터·근무조별 정류장 위치와 운행 시각을 확인하세요.',
  alternates: { canonical: '/' },
};

export default function Home() {
  const { lastUpdated = '', sourceStartedAt = '' } = readDataMetadata();

  return (
    <main className="home-page">
      <header className="route-home-heading">
        <span><ShuttleIcon name="bus" />쿠팡 물류센터</span>
        <h1>오늘의 <em>셔틀 노선</em></h1>
        <p>내가 탈 정류장과 탑승 시각을 확인해 보세요.</p>
      </header>
      <ShuttleExplorer reviewedAt={lastUpdated} sourceStartedAt={sourceStartedAt} />

      <nav className="home-links" aria-label="셔틀 이용 바로가기">
        <Link href="/stops"><span className="guide-art art-stop" /><strong>정류장 안내</strong>주소와 탑승 시간 확인</Link>
        <Link href="/centers"><span className="guide-art art-center" /><strong>센터 안내</strong>센터별 노선과 홈페이지</Link>
        <Link href="/guide"><span className="guide-art art-guide" /><strong>이용 가이드</strong>처음 타는 셔틀 이용법</Link>
      </nav>

      <div className="home-guide-wrap">
        <section className="home-guide premium-card">
          <div>
            <h2>탑승 전에 확인할 내용</h2>
            <p className="guide-intro">
              노선과 시간은 참고용입니다. 출발 전 소속 센터의 최신 공지를 확인하세요.
            </p>
          </div>

          <div className="guide-grid">
            <details className="guide-item">
              <summary>운행 시각·기상 변화</summary>
              <p>
                정류장에는 여유 있게 도착해 주세요. 폭설·폭우 등 현장 상황에 따라 운행이
                지연·우회·취소될 수 있습니다.
              </p>
            </details>
            <details className="guide-item">
              <summary>앱·승인·본인 확인</summary>
              <p>
                사용하는 앱과 승인 절차는 센터마다 다를 수 있습니다. 출근 확정 안내와 탑승
                가능 상태를 미리 확인해 주세요.
              </p>
            </details>
            <details className="guide-item">
              <summary>분실물 문의</summary>
              <p>
                버스에서 물건을 분실했다면 소속 센터 담당자 또는 해당 노선 운수사에 문의해
                주세요. 이 서비스에서는 분실물을 접수하지 않습니다.
              </p>
            </details>
            <details className="guide-item">
              <summary>데이터 업데이트 기준</summary>
              <p>
                원본 조회 시작은 전체 센터 자료를 수집하기 시작한 시각입니다.
                데이터 최종 업데이트에는 수동으로 수정한 시각도 포함합니다.
                실제 운행은 센터 공지를 확인하세요.
              </p>
            </details>
          </div>
        </section>

        <section className="home-resources premium-card" aria-labelledby="home-resources-title">
          <div>
            <h2 id="home-resources-title">도움말과 데이터 안내</h2>
            <p className="guide-intro">
              조회 결과를 읽는 방법과 데이터가 바뀌는 기준을 간단히 안내합니다.
            </p>
          </div>
          <div className="resource-grid">
            <Link href="/faq" className="resource-link">
              <strong>자주 묻는 질문</strong>
              <p>시간이 달라졌거나 주소가 맞지 않을 때 참고하세요.</p>
            </Link>
            <Link href="/operations" className="resource-link">
              <strong>데이터 운영 정책</strong>
              <p>데이터 출처와 수정 기준을 확인하세요.</p>
            </Link>
            <Link href="/updates" className="resource-link">
              <strong>데이터 변경 이력</strong>
              <p>내 정류장의 시각이 언제, 몇 분 바뀌었는지 확인하세요.</p>
            </Link>
          </div>
        </section>


      </div>
    </main>
  );
}
