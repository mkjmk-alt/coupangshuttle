import { SITE_URL } from '@/utils/siteUrl';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import CookieSettingsButton from '@/components/CookieSettingsButton';
import PrivacyConsent from '@/components/PrivacyConsent';
import SiteNavigation from '@/components/SiteNavigation';
import { SavedRoutesButton } from '@/components/RouteShortcuts';
import { PUBLISHER } from '@/utils/insights';
import './globals.css';
import 'leaflet/dist/leaflet.css';

const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();
const naverVerification = process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  icons: { apple: { url: '/apple-icon.png', sizes: '180x180', type: 'image/png' } },
  metadataBase: new URL(SITE_URL),
  title: '물류센터 셔틀맵 | 쿠팡 물류센터 셔틀 노선 안내',
  description: '쿠팡 물류센터 근무자를 위한 비공식 셔틀 노선·정류장 참고 안내 서비스',
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
  },
  other: {
    'google-adsense-account': PUBLISHER,
    ...(googleVerification && { 'google-site-verification': googleVerification }),
    ...(naverVerification && { 'naver-site-verification': naverVerification }),
  },
};

function Brand() {
  return (
    <Link href="/" className="brand-lockup" aria-label="물류센터 셔틀맵 홈">
      <span className="brand-mark">
        <Image src="/minibus.webp" alt="" width={48} height={48} unoptimized />
      </span>
      <span className="brand-name">
        물류센터 <em>셔틀맵</em>
      </span>
    </Link>
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body className="app-shell antialiased selection:bg-[var(--blue-soft)] selection:text-[var(--ink)]">
        <header className="site-header">
          <div className="header-inner">
            <Brand />
            <nav aria-label="주요 메뉴"><SiteNavigation /></nav>
            <SavedRoutesButton />
          </div>
        </header>

        <div className="page-shell">
          <div className="page-content"><PrivacyConsent>{children}</PrivacyConsent></div>

          <footer className="site-footer">
            <div className="footer-grid">
              <div className="footer-brand-block">
                <Brand />
                <p>
                  쿠팡 물류센터 근무자를 위한 비공식 셔틀 노선 참고 서비스입니다. 실제 운행 정보는
                  소속 센터의 공식 공지를 우선해 주세요.
                </p>
              </div>

              <nav className="footer-nav" aria-label="사이트 하단 메뉴">
                <div className="footer-column">
                  <h2>이용 안내</h2>
                  <Link href="/guide">셔틀 이용 가이드</Link>
                  <Link href="/centers">센터별 정보</Link>
                  <Link href="/faq">자주 묻는 질문</Link>
                  <Link href="/updates">데이터 변경 이력</Link>
                </div>
                <div className="footer-column">
                  <h2>정책 및 약관</h2>
                  <Link href="/operations">운영 및 데이터 정책</Link>
                  <Link href="/privacy">개인정보처리방침</Link>
                  <Link href="/terms">서비스 이용약관</Link>
                  <CookieSettingsButton />
                </div>
                <div className="footer-column">
                  <h2>문의·제보</h2>
                  <Link href="/contact">노선 오류·데이터 제보</Link>
                  <a href="http://pf.kakao.com/_FGhlX/chat" target="_blank" rel="noopener noreferrer">
                    카카오톡 채널 1:1 채팅
                  </a>
                  <a href="mailto:mkjmk3114@nate.com">mkjmk3114@nate.com</a>
                </div>
              </nav>
            </div>

            <div className="footer-meta">
              <p>© 2026 물류센터 셔틀맵.</p>
              <p>본 서비스는 쿠팡 및 관계사가 운영하는 공식 서비스가 아닙니다.</p>
            </div>
          </footer>
        </div>

        <nav className="mobile-nav" aria-label="모바일 주요 메뉴">
          <SiteNavigation mobile />
        </nav>

      </body>
    </html>
  );
}
