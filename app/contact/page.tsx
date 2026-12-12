import type { Metadata } from 'next';
import Link from 'next/link';
import ReportTemplate from './ReportTemplate';
import styles from './contact.module.css';

export const metadata: Metadata = {
  title: '문의 및 데이터 제보 | 물류센터 셔틀맵',
  description: '셔틀 노선 오류, 신규 정류장, 개인정보 및 서비스 운영 문의 채널입니다.',
  alternates: { canonical: '/contact' },
};

export default function Contact() {
  return (
    <main className="policy-page contact-page plain-content-page">
      <header>
        <h1>문의 및 데이터 제보</h1>
        <p>노선 오류나 이용 중 궁금한 점을 편한 채널로 보내 주세요.</p>
      </header>

      <nav className={styles.channels} aria-label="문의 채널">
        <a className={styles.kakao} href="http://pf.kakao.com/_FGhlX/chat" target="_blank" rel="noopener noreferrer">
          카카오톡 1:1 채팅 열기 <span aria-hidden="true">↗</span>
        </a>
        <a className={styles.email} href="mailto:mkjmk3114@nate.com">
          이메일 작성하기 <span aria-hidden="true">↗</span>
        </a>
      </nav>

      <section className={`contact-panel ${styles.channelDetails}`} aria-label="채널별 문의 안내">
        <div>
          <h2>카카오톡 채널</h2>
          <p>노선 오류, 신규 정류장, 시간표 변경을 알려 주세요. 공식 공지나 현장 안내 사진·스크린샷을 첨부할 수 있습니다.</p>
        </div>
        <div>
          <h2>이메일 문의</h2>
          <p>기술 오류, 개인정보, 서비스 운영·제휴 문의를 <a href="mailto:mkjmk3114@nate.com">mkjmk3114@nate.com</a>으로 보내 주세요. 확인 후 순차적으로 답변합니다.</p>
        </div>
      </section>

      <section id="report" className="contact-note">
        <h2>노선 오류 제보 양식</h2>
        <p>양식을 복사해 카카오톡이나 이메일에 붙여 넣으세요. 제목에 센터 코드와 노선명을 적고, 기술 오류라면 사용한 기기와 문제가 발생한 화면도 알려 주세요.</p>
        <ReportTemplate />
        <p className="contact-note-warning">
          <b>개인정보 주의</b> · 주민등록번호, 계좌번호, 건강정보, 비밀번호는 보내지 마세요.
          문의와 첨부 자료는 카카오 또는 이메일 제공자의 시스템을 통해 전송되며 오류 확인과 데이터 검토에 사용합니다.
        </p>
      </section>

      <section className="contact-resource-panel" aria-labelledby="contact-resource-title">
        <h2 id="contact-resource-title">도움말·정책</h2>
        <div className="contact-resource-links">
          <Link href="/guide">셔틀 이용 가이드</Link>
          <Link href="/faq">자주 묻는 질문</Link>
          <Link href="/centers">센터별 정보</Link>
          <Link href="/updates">데이터 변경 이력</Link>
          <Link href="/operations">운영 및 데이터 정책</Link>
          <Link href="/privacy">개인정보처리방침</Link>
          <Link href="/terms">서비스 이용약관</Link>
        </div>
      </section>
    </main>
  );
}
