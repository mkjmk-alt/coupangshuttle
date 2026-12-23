import type { Metadata } from 'next';
import Link from 'next/link';
import GuideAd from '@/components/GuideAd';
import { AlertSurvey } from '@/components/CommuteOffers';
import styles from './guide.module.css';

export const metadata: Metadata = {
  title: '셔틀 이용 가이드 | 물류센터 셔틀맵',
  description: '물류센터 셔틀 노선과 정류장 정보를 읽고 탑승 전에 확인하는 방법을 안내합니다.',
  alternates: { canonical: '/guide' },
};

export default function GuidePage() {
  return (
    <main className="policy-page guide-page content-page plain-content-page">
      <header>
        <h1>셔틀 이용 가이드</h1>
        <p>센터 선택부터 탑승 위치 확인까지 세 단계로 알아보세요.</p>
      </header>
      <div className="guide-actions">
        <nav aria-label="노선 조회 방법">
          <ol className={styles.steps}>
            <li><a href="#guide-center">센터 선택</a></li>
            <li><a href="#guide-route">근무조·노선 선택</a></li>
            <li><a href="#guide-stop">정류장 확인</a></li>
          </ol>
        </nav>
        <Link className={styles.cta} href="/stops">정류장 찾아보기 <span aria-hidden="true">→</span></Link>
      </div>

      <div className="content-stack policy-copy">
        <section id="guide-center">
          <h2>1. 센터 선택</h2>
          <p><Link href="/centers">센터 안내</Link>에서 출근할 물류센터를 선택하세요. 센터 코드와 주소를 확인한 뒤 근무조와 노선을 고르면 정류장별 시각이 펼쳐집니다. <Link href="/updates">변경 이력</Link>에서 센터를 검색하면 이전 시각과 비교할 수 있습니다.</p>
        </section>

        <section id="guide-route">
          <h2>2. 근무조·노선 선택</h2>
          <p>출근일의 근무조를 고르면 해당 조의 노선이 표시됩니다. <Link href="/">지도 화면</Link>에서 노선을 2~5개 담고 ‘선택한 노선 비교하기’를 누르세요. 별도 조건이나 시간 제한 없이 무료로 비교할 수 있습니다.</p>
          <p>센터를 고르기 전에 ‘정류장으로 센터 찾기’에서 역 이름이나 동 이름을 검색해 보세요. 같은 출구도 승차 지점이 다를 수 있으니 주소와 근무조를 확인하고 결과를 눌러 시간표를 여세요.</p>
          <p>노선명을 모르면 <Link href="/stops">정류장 안내</Link>에서 센터를 선택하고 ‘이 센터 전체에서 찾기’를 누르세요. 역 이름이나 주소로 검색한 뒤 해당 근무조의 시간표를 열 수 있습니다.</p>
          <p>자주 타는 노선은 ‘노선 저장’을 누르면 이 브라우저에서 다시 열 수 있습니다. 다른 사람에게는 ‘링크 복사’로 시간표를 공유하세요.</p>
          <p>‘변경 알림 켜기’를 누르면 이후 달라진 시각과 승차 안내를 무료로 알려 드립니다. 사이트나 앱을 열거나 돌아올 때, 이용 중에는 5분마다 확인합니다. ‘기기 알림 허용’을 선택하면 확인한 변경을 기기에도 표시합니다. 완전히 닫혀 있을 때는 다음에 열 때 확인합니다.</p>
          <p>‘저장한 노선’에서 시각과 승차 안내가 바뀐 내용을 확인하세요. 다른 브라우저나 주소로 옮길 때는 ‘내보내기’로 저장한 파일을 새 화면에서 ‘가져오기’로 열고 추가할 목록을 확인하세요. 기존 노선은 유지됩니다. 알림과 권한은 새 주소에서 다시 설정하세요.</p>
          <p>이전 주소에서 저장한 노선이 있다면 <a href="https://coupangshuttle.pages.dev/?transfer=1#saved-routes"
            target="_blank" rel="noopener noreferrer">이전 주소의 저장 목록 열기</a>에서 내보낸 다음
            {' '}<a href="https://shuttlemap.pages.dev/#saved-routes">새 주소에서 가져오기</a>를 선택하세요.</p>
          <p>선택창이 비어 있으면 센터를 먼저 선택했는지 확인하세요. 센터 정보를 처음 불러올 때는 잠시 시간이 걸릴 수 있습니다.</p>
        </section>

        <section id="guide-stop">
          <h2>3. 정류장 확인</h2>
          <p>지도나 정류장 안내의 시간표에서 ‘탑승지 고정’을 누르면 홈 상단에 내 탑승지와 예정 시각, 길찾기가 표시됩니다. 이 브라우저에 한 곳만 고정할 수 있습니다. 다른 곳을 고정하면 기존 탑승지가 바뀌고, ‘고정 해제’를 누르면 지워집니다. 저장한 노선 파일에는 포함되지 않습니다.</p>
          <p>‘오늘’이나 ‘내일’을 선택해 한국 시간 기준으로 출발까지 남은 시간을 확인하세요. 시간표로 계산한 예정 시각이며 실제 차량 위치와 당일 운행 여부는 반영하지 않습니다. 퇴근 하차 시각이나 확인이 필요한 시각에는 남은 시간을 표시하지 않습니다.</p>
          <p>‘길찾기’에서 지도를 선택하면 정류장까지 경로를 찾을 수 있습니다. 현재 위치 사용은 선택 사항입니다. 위치가 불확실한 경우에는 정류장 검색 결과나 센터 공지에서 실제 탑승 장소를 대조하세요.</p>
          <p>목록의 번호는 정차 순서이고, 시간은 해당 정류장의 탑승 기준 시각입니다. 비슷한 이름의 정류장은 도로명과 건물명을 대조하고 주소 복사나 지도 앱으로 위치를 확인하세요. 정류장 사진이 있으면 탑승 위치를 사진과 대조하세요. 위치나 시각이 미확인으로 표시되면 센터 공지를 확인하세요.</p>
          <h3 className={styles.subheading}>탑승 전 확인할 것</h3>
          <ul className="content-checklist">
            <li>출근일과 근무조가 소속 센터의 최신 공식 공지와 일치하는지 확인하세요.</li>
            <li>교통 통제와 기상 상황에 따라 지연·우회·취소될 수 있습니다. 안내 시각 전에 도착해 현장 표지와 기사 안내를 확인하세요.</li>
            <li>분실물, 탑승 승인, 출근 확정 여부는 소속 센터 또는 운수사에 문의하세요.</li>
          </ul>
        </section>

        <section className="content-callout content-callout-blue">
          <h2>데이터 출처와 한계</h2>
          <p>물류센터 셔틀맵은 근무자를 위한 비공식 안내 서비스입니다. 공개 센터별 추출 자료를 사용하고 제보를 검토해 수동 보정합니다. 자동 배포와 수동 변경 시각은 별도로 기록합니다. <Link href="/operations">운영 및 데이터 정책</Link></p>
          <p>실제 운행은 소속 센터의 최신 공식 공지를 기준으로 확인하세요. 주소·시간·노선이 다르면 변경 내용과 확인 날짜를 <Link href="/contact">문의 및 데이터 제보</Link>로 보내 주세요.</p>
        </section>
      </div>
      <AlertSurvey />
      <div className="content-links">
        <Link href="/">지도로 돌아가기</Link>
        <Link href="/faq">자주 묻는 질문 보기</Link>
        <Link href="/privacy">개인정보처리방침</Link>
      </div>
      <GuideAd />
    </main>
  );
}
