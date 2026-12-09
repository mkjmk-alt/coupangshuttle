'use client';

import Script from 'next/script';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';

type ConsentChoice = 'accepted' | 'rejected';

const STORAGE_KEY = 'csm_ad_consent_v1';
const ADSENSE_CLIENT = 'ca-pub-7954802956462064';

const noSubscription = () => () => {};
const serverChoice = () => undefined;

function readStoredChoice(): ConsentChoice | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'accepted' || stored === 'rejected' ? stored : null;
  } catch {
    return null;
  }
}

export default function PrivacyConsent() {
  const storedChoice = useSyncExternalStore(noSubscription, readStoredChoice, serverChoice);
  const [choiceThisPage, setChoiceThisPage] = useState<ConsentChoice | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const ready = storedChoice !== undefined;
  const choice = choiceThisPage ?? storedChoice;

  useEffect(() => {
    const openConsentPanel = () => setPanelOpen(true);
    window.addEventListener('csm:open-consent', openConsentPanel);
    return () => window.removeEventListener('csm:open-consent', openConsentPanel);
  }, []);

  const saveChoice = (nextChoice: ConsentChoice) => {
    const adsWereLoaded = choice === 'accepted';

    try {
      window.localStorage.setItem(STORAGE_KEY, nextChoice);
    } catch {
      // 저장이 차단된 브라우저에서도 현재 페이지의 선택은 적용합니다.
    }

    setChoiceThisPage(nextChoice);
    setPanelOpen(false);

    // 이미 로드된 광고 스크립트는 페이지에서 제거할 수 없으므로 철회 시 새로고침합니다.
    if (adsWereLoaded && nextChoice === 'rejected') {
      window.location.reload();
    }
  };

  return (
    <>
      {ready && choice === 'accepted' && (
        <Script
          id="google-adsense-after-consent"
          async
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
          crossOrigin="anonymous"
          strategy="afterInteractive"
        />
      )}

      {ready && (panelOpen || choice === null) && (
        <div
          className="consent-panel"
          role="dialog"
          aria-labelledby="privacy-consent-title"
        >
          <div className="consent-body">
            <div>
              <strong id="privacy-consent-title">선택적 광고 쿠키</strong>
              <p>동의하면 Google AdSense가 광고 제공과 성과 측정에 쿠키와 기기 정보를 사용합니다. 거부해도 셔틀 조회를 이용할 수 있습니다.{' '}
                <Link href="/privacy" aria-label="개인정보처리방침 자세히 보기">자세히 보기</Link>
              </p>
            </div>
            <div className="consent-actions">
              <button type="button" onClick={() => saveChoice('rejected')}>거부하고 계속</button>
              <button type="button" onClick={() => saveChoice('accepted')}>광고 쿠키 동의</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
